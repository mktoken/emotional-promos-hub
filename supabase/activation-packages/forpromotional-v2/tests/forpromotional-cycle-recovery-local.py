#!/usr/bin/env python3
"""Run the manual recovery against a disposable, Unix-socket-only PostgreSQL cluster."""
import argparse
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tempfile
import uuid

parser = argparse.ArgumentParser()
parser.add_argument("--pg-bin", help="Directory containing initdb, pg_ctl and psql")
args = parser.parse_args()
bindir = Path(args.pg_bin).resolve() if args.pg_bin else Path(shutil.which("initdb") or "").parent
for name in ("initdb", "pg_ctl", "psql"):
    if not (bindir / name).is_file():
        raise SystemExit("Specify --pg-bin with local PostgreSQL binaries")

package = Path(__file__).resolve().parents[1]
recovery = package / "recovery/24_recover_interrupted_forpromotional_cycle.sql"
fixtures = package / "tests/fixtures"

with tempfile.TemporaryDirectory(prefix="pe-recovery-pg-") as tmpstr:
    tmp = Path(tmpstr)
    data, socket = tmp / "data", tmp / "socket"
    socket.mkdir()
    env = {"HOME": tmpstr, "PATH": str(bindir) + ":/usr/bin:/bin", "PGCONNECT_TIMEOUT": "3", "LC_ALL": "C", "LANG": "C"}

    def command(name, *arguments, input_text=None, expected_error=None):
        p = subprocess.run([str(bindir / name), *map(str, arguments)], input=input_text,
                           text=True, capture_output=True, env=env)
        if expected_error:
            if p.returncode == 0 or expected_error not in p.stderr:
                raise AssertionError("Expected error " + expected_error + ": " + p.stderr[-1500:])
        elif p.returncode:
            raise RuntimeError(name + " failed: " + p.stderr[-2500:])
        return p.stdout.strip()

    psql = ("-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", socket, "-p", "5432", "-U", "postgres", "-d", "postgres")

    def sql(text, expected_error=None, variables=None):
        opts = list(psql)
        for key, value in (variables or {}).items():
            opts += ["-v", key + "=" + str(value)]
        return command("psql", *opts, input_text=text, expected_error=expected_error)

    def recover(run, candidate, action, stopped="true", expected_error=None):
        variables = {"run_id": str(uuid.UUID(run)), "candidate_id": str(uuid.UUID(candidate)),
                     "action": action, "worker_stopped": stopped, "incident_ref": "LOCAL-TEST-001"}
        opts = list(psql)
        for key, value in variables.items():
            opts += ["-v", key + "=" + value]
        return command("psql", *opts, "-f", recovery, expected_error=expected_error)

    def begin(key):
        return json.loads(sql("SELECT public.pe_forpromotional_cycle_begin_v1('" + key + "', 'local-test');"))

    def snapshot(run, candidate):
        run, candidate = str(uuid.UUID(run)), str(uuid.UUID(candidate))
        return json.loads(sql(
            "SELECT jsonb_build_object('run', r.status, 'candidate', c.status, 'generation', g.status, "
            "'current_is_base', rel.generation_id = c.base_generation_id, "
            "'current_is_candidate', rel.generation_id = c.catalog_generation_id, "
            "'automatic', s.automatic_enabled, 'cycle_state', s.status) "
            "FROM public.forpromotional_atomic_cycle_runs r "
            "JOIN public.forpromotional_atomic_candidates c ON c.id = r.candidate_id "
            "JOIN public.catalog_price_cache_v2_generations g ON g.id = c.catalog_generation_id "
            "JOIN public.catalog_price_v2_releases rel ON rel.is_current "
            "JOIN public.forpromotional_atomic_cycle_state s ON s.provider_code = 'forpromotional' "
            "WHERE r.id = '" + run + "' AND c.id = '" + candidate + "';"))

    started = False
    try:
        command("initdb", "-D", data, "-U", "postgres", "--auth=trust", "--no-locale", "-E", "UTF8")
        opts = "-c listen_addresses='' -c unix_socket_directories=" + shlex.quote(str(socket))
        try:
            command("pg_ctl", "-D", data, "-l", tmp / "postgres.log", "-o", opts, "-w", "start")
        except RuntimeError as exc:
            log = tmp / "postgres.log"
            raise RuntimeError(str(exc) + ("\n" + log.read_text()[-1500:] if log.exists() else "")) from exc
        started = True
        assert sql("SHOW listen_addresses;") == ""

        sql((fixtures / "forpromotional-cycle-recovery.sql").read_text())
        legacy = (package / "03_install_policy_disabled.sql").read_text()
        start = legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end = legacy.index("$function$;", start) + len("$function$;")
        sql(legacy[start:end])
        for name in ("10_install_atomic_staging.sql", "10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql", "22_forpromotional_certification_integrity_v3.sql"):
            sql((package / name).read_text())
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = true, status = 'idle';")

        first = begin("local-interrupted-001")
        run, candidate = first["run_id"], first["candidate_id"]
        sql("UPDATE public.forpromotional_atomic_cycle_runs SET started_at = now() - interval '30 days' WHERE id = '" + run + "';")
        sql("SELECT public.pe_forpromotional_cycle_begin_v1('local-blocked-002', 'local-test');",
            expected_error="another ForPromotional automatic cycle is running")
        recover(run, candidate, "abort_before_activation", expected_error="automatic cycle must be paused")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = false, status = 'disabled';")
        recover(run, candidate, "abort_before_activation", stopped="false", expected_error="explicit worker stop")
        recover(run, str(uuid.uuid4()), "abort_before_activation", expected_error="query returned no rows")
        recover(run, candidate, "confirm_after_activation", expected_error="activation cannot be confirmed")
        before = snapshot(run, candidate)
        assert before["run"] == "running" and before["candidate"] == "building" and before["current_is_base"]
        recover(run, candidate, "abort_before_activation")
        after = snapshot(run, candidate)
        assert after == {"run": "failed", "candidate": "failed", "generation": "failed",
                         "current_is_base": True, "current_is_candidate": False,
                         "automatic": False, "cycle_state": "disabled"}, after
        recover(run, candidate, "abort_before_activation", expected_error="run and candidate must be linked")

        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = true, status = 'idle';")
        partial = begin("local-partial-close-003")
        partial_run, partial_candidate = partial["run_id"], partial["candidate_id"]
        sql("UPDATE public.forpromotional_atomic_candidates SET status = 'failed' WHERE id = '" + partial_candidate + "';")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = false, status = 'disabled';")
        recover(partial_run, partial_candidate, "abort_before_activation")
        partial_after = snapshot(partial_run, partial_candidate)
        assert partial_after["run"] == "failed" and partial_after["candidate"] == "failed"
        assert partial_after["generation"] == "failed" and partial_after["current_is_base"]

        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = true, status = 'idle';")
        second = begin("local-activated-004")
        run2, candidate2 = second["run_id"], second["candidate_id"]
        sql((fixtures / "forpromotional-cycle-recovery-active.sql").read_text(),
            variables={"candidate_id": str(uuid.UUID(candidate2))})
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled = false, status = 'disabled';")
        before_active = snapshot(run2, candidate2)
        assert before_active["run"] == "running" and before_active["candidate"] == "active" and before_active["current_is_candidate"]
        recover(run2, candidate2, "abort_before_activation", expected_error="cannot be safely aborted")
        sql("UPDATE public.producto_proveedor_stock SET cantidad = 999 WHERE id = md5('stock')::uuid;")
        recover(run2, candidate2, "confirm_after_activation", expected_error="live values differ")
        sql("UPDATE public.producto_proveedor_stock SET cantidad = 10 WHERE id = md5('stock')::uuid;")
        recover(run2, candidate2, "confirm_after_activation")
        after_active = snapshot(run2, candidate2)
        assert after_active["run"] == "succeeded" and after_active["candidate"] == "active"
        assert after_active["current_is_candidate"] and not after_active["automatic"]
        assert after_active["cycle_state"] == "disabled"
        recover(run2, candidate2, "confirm_after_activation", expected_error="run and candidate must be linked")
        print(json.dumps({"ok": True, "old_run_remained_blocked": True, "paused_and_attested_required": True,
                          "aborted": after, "activated_preserved": after_active,
                          "changed_live_stock_blocked": True, "partial_close_recovered": True, "repeat_blocked": True}, sort_keys=True))
    finally:
        if started or (data / "postmaster.pid").exists():
            command("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")
