#!/usr/bin/env python3
"""Synthetic integration harness. Starts a disposable Unix-socket-only PostgreSQL.
Requires local PostgreSQL binaries and Node 24. Never connects to an existing DB.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tempfile
import time

parser = argparse.ArgumentParser()
parser.add_argument("--pg-bin", help="Local directory containing initdb, pg_ctl and psql")
parser.add_argument("--node", default="node")
args = parser.parse_args()
bindir = Path(args.pg_bin).resolve() if args.pg_bin else Path(shutil.which("initdb") or "").parent
for binary in ("initdb", "pg_ctl", "psql"):
    if not (bindir / binary).is_file():
        raise SystemExit("Specify --pg-bin with local PostgreSQL binaries")
package = Path(__file__).resolve().parents[1]
fixture = package / "tests/fixtures/forpromotional-cycle-recovery.sql"

def literal(value):
    return "'" + str(value).replace("'", "''") + "'"

def json_sql(value):
    return literal(json.dumps(value, ensure_ascii=True, separators=(",", ":"))) + "::jsonb"

with tempfile.TemporaryDirectory(prefix="pe-daily-pg-") as directory:
    tmp = Path(directory)
    data, socket = tmp / "data", tmp / "socket"
    socket.mkdir()
    env = {"HOME": directory, "PATH": str(bindir) + ":/usr/bin:/bin", "LC_ALL": "C", "LANG": "C",
           "PGCONNECT_TIMEOUT": "3"}

    def run(binary, *arguments, stdin=None, expected_error=None):
        process = subprocess.run([str(bindir / binary), *map(str, arguments)], input=stdin,
                                 text=True, capture_output=True, env=env)
        if expected_error:
            if process.returncode == 0 or expected_error not in process.stderr:
                raise AssertionError("Expected " + expected_error + ": " + process.stderr[-2000:])
        elif process.returncode:
            raise RuntimeError(binary + ": " + process.stderr[-2500:])
        return process.stdout.strip()

    psql = ("-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", socket, "-p", "5432", "-U", "postgres", "-d", "postgres")

    def sql(statement, expected_error=None):
        return run("psql", *psql, stdin=statement, expected_error=expected_error)

    def query(statement):
        return json.loads(sql(statement))

    def parallel_queries(statements):
        barrier = Barrier(len(statements))
        def execute(statement):
            barrier.wait(timeout=10)
            return query(statement)
        with ThreadPoolExecutor(max_workers=len(statements)) as pool:
            return list(pool.map(execute, statements))

    started = False
    try:
        run("initdb", "-D", data, "-U", "postgres", "--auth=trust", "--no-locale", "-E", "UTF8")
        options = "-c listen_addresses='' -c unix_socket_directories=" + shlex.quote(str(socket))
        run("pg_ctl", "-D", data, "-l", tmp / "postgres.log", "-o", options, "-w", "start")
        started = True
        assert sql("SHOW listen_addresses;") == ""
        sql(fixture.read_text())
        legacy = (package / "03_install_policy_disabled.sql").read_text()
        start = legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end = legacy.index("$function$;", start) + len("$function$;")
        sql(legacy[start:end])
        for name in ("10_install_atomic_staging.sql", "10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql",
                     "22_forpromotional_certification_integrity_v3.sql",
                     "25_forpromotional_daily_source_snapshot.sql"):
            sql((package / name).read_text())

        # The gate must skip while disabled. No provider is contacted.
        daily = "SELECT public.pe_forpromotional_cycle_begin_daily_v1("
        assert query(daily + "'disabled','local-test');")["reason"] == "automatic_cycle_disabled"
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true, status='idle';")
        starts = parallel_queries(["SET ROLE service_role; " + daily + literal("parallel-" + str(i)) + ",'local-test');" for i in range(4)])
        assert sum(not r.get("skipped", False) for r in starts) == 1
        assert all(r.get("reason") == "cycle_in_progress" for r in starts if r.get("skipped"))
        cycle = next(r for r in starts if not r.get("skipped", False))
        candidate, run_id = cycle["candidate_id"], cycle["run_id"]
        claim_sql = "SELECT public.pe_forpromotional_claim_source_v1(" + literal(candidate) + "::uuid);"
        claims = parallel_queries(["SET ROLE service_role; " + claim_sql] * 4)
        assert sum(r["acquired"] is True for r in claims) == 1
        claim = next(r for r in claims if r["acquired"])

        def item(sku):
            return {"id_articulo": sku, "id_artd": sku + "-1", "modelo": "MODEL",
                    "color": "AZUL", "talla": "", "precio": 100, "precio_desc": 75,
                    "opc_promo": "N", "opc_unico": "N", "inventario": 42}

        records = [item("A"), item("B"), item("B"), item("C")]
        module = (package / "functions/_shared/forpromotional-reconciliation.ts").as_uri()
        script = """
          import { readFileSync } from 'node:fs';
          const m = await import(process.argv[1]);
          const r = m.reconcileForPromotionalItems(JSON.parse(readFileSync(0, 'utf8')));
          const s = await m.buildForPromotionalSnapshot(r);
          process.stdout.write(JSON.stringify(s));
        """
        result = subprocess.run([args.node, "--experimental-strip-types", "--input-type=module", "-e", script, module],
                                input=json.dumps(records), text=True, capture_output=True, check=True)
        snapshot = json.loads(result.stdout)
        ordered = sorted(records, key=lambda r: r["id_articulo"])
        def capture(rows, claim_id, fingerprint=None, manifest=None):
            return ("SELECT public.pe_forpromotional_capture_source_v1(" + literal(candidate) + "::uuid,"
                    + literal(claim_id) + "::uuid," + literal(fingerprint or snapshot["fingerprint"]) + ","
                    + json_sql(rows) + "," + json_sql(snapshot["variants"] if manifest is None else manifest) + ");")

        sql(capture(ordered, "00000000-0000-0000-0000-000000000000"),
            expected_error="source claim not confirmed")
        tampered = [dict(r) for r in ordered]
        tampered[0]["precio_desc"] = 1
        sql(capture(tampered, claim["claim_id"]), expected_error="raw source does not match V3 manifest")
        read = "SELECT public.pe_forpromotional_read_source_v1(" + literal(candidate) + "::uuid,"
        assert query(read + "0,2);")["found"] is False
        captures = parallel_queries(["SET ROLE service_role; " + capture(ordered, claim["claim_id"])] * 4)
        assert sum(r["idempotent"] is False for r in captures) == 1
        assert sum(r["idempotent"] is True for r in captures) == 3
        sql(capture(ordered, "00000000-0000-0000-0000-000000000000"), expected_error="source capture differs")
        sql(capture(ordered, claim["claim_id"], "0" * 64), expected_error="source capture differs")
        sql(capture(tampered, claim["claim_id"]), expected_error="source capture differs")
        bad_manifest = [dict(m) for m in snapshot["variants"]]
        bad_manifest[0]["variant_hash"] = "0" * 64
        sql(capture(ordered, claim["claim_id"], manifest=bad_manifest), expected_error="source capture differs")
        first, last = query(read + "0,2);"), query(read + "2,2);")
        assert first["record_count"] == 4 and first["unique_count"] == 3 and first["duplicate_count"] == 1
        assert first["source_fingerprint"] == snapshot["fingerprint"] == last["source_fingerprint"]
        assert first["page_variant_count"] == 2 and last["page_variant_count"] == 1
        assert len(first["records"]) == 3 and len(last["records"]) == 1
        sql(read + "3,2);", expected_error="source binding or offset mismatch")
        assert sql("SELECT has_function_privilege('anon', "
                   "'public.pe_forpromotional_read_source_v1(uuid,integer,integer)', 'EXECUTE');") == "f"
        assert sql("SELECT has_table_privilege('authenticated', "
                   "'public.forpromotional_atomic_source_snapshot_rows', 'SELECT');") == "f"
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text(),
            expected_error="pause automatic cycle before rollback")

        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false, status='disabled';")
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text(),
            expected_error="unfinished cycle or candidate prevents rollback")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true, status='running';")
        sql("UPDATE public.forpromotional_atomic_candidates SET status='failed' WHERE id=" + literal(candidate) + "::uuid;"
            + "SELECT public.pe_forpromotional_cycle_finish_v1(" + literal(run_id) + "::uuid,'failed','{}','synthetic');")
        assert query(daily + "'retry','local-test');")["reason"] == "retry_backoff"
        sql("UPDATE public.forpromotional_atomic_cycle_state SET last_success_at=now() WHERE provider_code='forpromotional';")
        assert query(daily + "'after-success','local-test');")["reason"] == "daily_cycle_already_completed"
        sql("UPDATE public.forpromotional_atomic_cycle_state SET last_success_at=NULL WHERE provider_code='forpromotional';"
            + "INSERT INTO public.forpromotional_atomic_cycle_runs(idempotency_key,status) VALUES "
              "('synthetic-2','failed'),('synthetic-3','failed');")
        assert query(daily + "'limit','local-test');")["reason"] == "daily_attempt_limit"
        # Start a second synthetic candidate on a new test day and complete its real SQL flow.
        sql("UPDATE public.forpromotional_atomic_cycle_runs SET started_at=now()-interval '2 days';")
        second = query(daily + "'complete-cycle','local-test');")
        candidate2, run2 = second["candidate_id"], second["run_id"]
        claim2 = query("SELECT public.pe_forpromotional_claim_source_v1(" + literal(candidate2) + "::uuid);")["claim_id"]
        raw2 = {"id_articulo": "TEST000001", "id_artd": "D000001", "modelo": "MODELO 000001",
                "color": "AZUL", "talla": "", "precio": 400, "precio_desc": 57.38,
                "opc_promo": "N", "opc_unico": "N", "inventario": 10, "categoria": "SINTETICO"}
        second_result = subprocess.run([args.node, "--experimental-strip-types", "--input-type=module", "-e", script, module],
                                       input=json.dumps([raw2]), text=True, capture_output=True, check=True)
        snapshot2 = json.loads(second_result.stdout)
        assert snapshot2["fingerprint"] != snapshot["fingerprint"]
        mixed = ("SELECT public.pe_forpromotional_capture_source_v1(" + literal(candidate2) + "::uuid,"
                 + literal(claim2) + "::uuid," + literal(snapshot["fingerprint"]) + ","
                 + json_sql([raw2]) + "," + json_sql(snapshot2["variants"]) + ");")
        sql(mixed, expected_error="snapshot manifest does not match fingerprint or counts")
        completion = (package / "tests/fixtures/forpromotional-daily-source-complete.sql").read_text()
        completion = completion.replace(":'candidate_id'", literal(candidate2)).replace(":'claim_id'", literal(claim2))
        sql(completion)
        assert query("SELECT public.pe_forpromotional_complete_source_v1(" + literal(candidate2) + "::uuid," +
                     literal(snapshot2["fingerprint"]) + ");")["idempotent"] is True
        reread = query("SET ROLE service_role; SELECT public.pe_forpromotional_read_source_v1(" + literal(candidate2) + "::uuid,0,1);")
        assert reread["complete"] is True and reread["records"] == []
        replay = ("SET ROLE service_role; SELECT public.pe_forpromotional_capture_source_v1(" + literal(candidate2)
                  + "::uuid," + literal(claim2) + "::uuid," + literal(snapshot2["fingerprint"]) + ","
                  + json_sql([raw2]) + "," + json_sql(snapshot2["variants"]) + ");")
        assert query(replay)["idempotent"] is True
        assert sql("SELECT status FROM public.forpromotional_atomic_candidates WHERE id=" + literal(candidate2) + "::uuid;") == "active"
        assert sql("SELECT count(*) FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id=" + literal(candidate2) + "::uuid;") == "0"
        assert sql("SELECT completed_at IS NOT NULL AND source_fingerprint=" + literal(snapshot2["fingerprint"]) +
                   " FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id=" + literal(candidate2) + "::uuid;") == "t"
        sql("SELECT public.pe_forpromotional_cycle_finish_v1(" + literal(run2) + "::uuid,'succeeded','{}',NULL);")
        assert query(daily + "'after-real-success','local-test');")["reason"] == "daily_cycle_already_completed"

        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false, status='disabled';")
        # Rollback must fail closed on drift of every table. Each change lives
        # in a transaction that is discarded when the guard rejects it.
        rollback = (package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text()
        archive_tables = {
            "forpromotional_atomic_daily_policy_backup": "singleton",
            "forpromotional_atomic_source_claims": "candidate_id",
            "forpromotional_atomic_source_snapshots": "candidate_id",
            "forpromotional_atomic_source_snapshot_rows": "candidate_id",
        }
        for table, column in archive_tables.items():
            for change in (
                f"ALTER TABLE public.{table} ADD COLUMN unexpected_column text;",
                f"GRANT SELECT ON public.{table} TO service_role;",
                f"GRANT SELECT ({column}) ON public.{table} TO authenticated;",
                f"ALTER TABLE public.{table} DISABLE ROW LEVEL SECURITY;",
            ):
                sql("BEGIN;\n" + change + "\n" + rollback,
                    expected_error="table structure or permissions changed")
        for change in (
            "CREATE INDEX daily_guard_probe ON public.forpromotional_atomic_source_claims (claimed_at);",
            "ALTER TABLE public.forpromotional_atomic_source_claims ADD CONSTRAINT daily_guard_probe CHECK (claimed_at IS NOT NULL);",
            "CREATE POLICY daily_guard_probe ON public.forpromotional_atomic_source_claims USING (true);",
        ):
            sql("BEGIN;\n" + change + "\n" + rollback,
                expected_error="table structure or permissions changed")
        sql("BEGIN; UPDATE public.forpromotional_atomic_daily_policy_backup "
            "SET table_hashes=table_hashes - 'forpromotional_atomic_source_claims';\n" + rollback,
            expected_error="incomplete table definition evidence")
        # An existing lock must make rollback fail immediately instead of racing DDL.
        holder = subprocess.Popen([str(bindir / "psql"), *map(str, psql), "-c",
            "BEGIN; LOCK TABLE public.forpromotional_atomic_source_claims IN ACCESS EXCLUSIVE MODE; "
            "SELECT pg_sleep(3); ROLLBACK;"], env=dict(env, PGAPPNAME="pe-sql26-lock-test"),
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            deadline = time.monotonic() + 2
            while time.monotonic() < deadline:
                locked = sql("SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid "
                    "WHERE a.application_name='pe-sql26-lock-test' AND l.granted "
                    "AND l.relation='public.forpromotional_atomic_source_claims'::regclass "
                    "AND l.mode='AccessExclusiveLock';")
                if locked == "1": break
                time.sleep(0.02)
            else: raise AssertionError("holder did not acquire its test lock")
            sql(rollback, expected_error="could not obtain lock on relation")
            # PostgreSQL permits GRANT even while the table is exclusively locked.
            sql("BEGIN; SET LOCAL lock_timeout='150ms'; GRANT SELECT ON public.forpromotional_atomic_source_claims "
                "TO service_role; ROLLBACK;")
        finally:
            stdout, stderr = holder.communicate(timeout=6)
            if holder.returncode: raise RuntimeError("lock holder: " + stderr[-1000:])
        # Commit a GRANT between the precheck and schema moves. The final ACL
        # check must abort and roll back all moves.
        delayed = rollback.replace("-- Preserve captured evidence", "SELECT pg_sleep(3);\n-- Preserve captured evidence", 1)
        assert delayed != rollback
        mover = subprocess.Popen([str(bindir / "psql"), *map(str, psql), "-c", delayed],
            env=dict(env, PGAPPNAME="pe-sql26-grant-race"), text=True,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        granted = False
        try:
            deadline = time.monotonic() + 2
            while time.monotonic() < deadline:
                sleeping = sql("SELECT count(*) FROM pg_stat_activity WHERE application_name="
                    "'pe-sql26-grant-race' AND wait_event='PgSleep';")
                if sleeping == "1": break
                time.sleep(0.02)
            else: raise AssertionError("rollback did not reach the test pause")
            sql("SET lock_timeout='500ms'; GRANT SELECT ON public.forpromotional_atomic_source_claims TO service_role;")
            granted = True
            stdout, stderr = mover.communicate(timeout=8)
            assert mover.returncode != 0 and "table permissions changed during rollback" in stderr, stderr[-2000:]
            assert sql("SELECT to_regnamespace('pe_forpromotional_source_v1_archive') IS NULL;") == "t"
        finally:
            if mover.poll() is None: mover.communicate(timeout=8)
            if granted: sql("REVOKE SELECT ON public.forpromotional_atomic_source_claims FROM service_role;")
        # After all moves and checks, neither table nor column ACLs may change
        # before commit. Force an abort after the probe so the normal rollback remains testable.
        paused_commit = rollback.replace("COMMIT;", "SELECT pg_sleep(3); DO $probe$ BEGIN "
            "RAISE EXCEPTION 'post-move probe finished'; END $probe$; COMMIT;", 1)
        moving = subprocess.Popen([str(bindir / "psql"), *map(str, psql), "-c", paused_commit],
            env=dict(env, PGAPPNAME="pe-sql26-postmove"), text=True,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                sleeping = sql("SELECT count(*) FROM pg_stat_activity WHERE application_name="
                    "'pe-sql26-postmove' AND wait_event='PgSleep';")
                if sleeping == "1": break
                time.sleep(0.02)
            else: raise AssertionError("post-move probe did not start")
            def check_locked_acl(item):
                table, column = item
                sql(f"BEGIN; SET LOCAL lock_timeout='250ms'; GRANT SELECT ON public.{table} "
                    "TO service_role; ROLLBACK;", expected_error="canceling statement due to lock timeout")
                sql(f"BEGIN; SET LOCAL lock_timeout='250ms'; GRANT SELECT ({column}) ON public.{table} "
                    "TO authenticated; ROLLBACK;", expected_error="canceling statement due to lock timeout")
            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(check_locked_acl, archive_tables.items()))
        finally:
            stdout, stderr = moving.communicate(timeout=8)
            assert moving.returncode != 0 and "post-move probe finished" in stderr, stderr[-2000:]
        assert sql("SELECT to_regnamespace('pe_forpromotional_source_v1_archive') IS NULL;") == "t"
        # Pause the actual rollback at a chosen point in its transaction.
        def start_function_probe(marker, app, fail_after_pause=False):
            pause = "SELECT pg_sleep(3);\n"
            if fail_after_pause:
                pause += "DO $probe$ BEGIN RAISE EXCEPTION 'function probe finished'; END $probe$;\n"
            script = rollback.replace(marker, pause + marker, 1)
            assert script != rollback
            proc = subprocess.Popen([str(bindir / "psql"), *map(str, psql), "-c", script],
                env=dict(env, PGAPPNAME=app), text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                if sql("SELECT count(*) FROM pg_stat_activity WHERE application_name=" + literal(app) +
                       " AND wait_event='PgSleep';") == "1": return proc
                if proc.poll() is not None: raise AssertionError(proc.communicate()[1][-2000:])
                time.sleep(0.02)
            proc.communicate(timeout=8)
            raise AssertionError("function probe did not reach its pause")

        # An owner without CREATE on the source schema can move its function
        # to a schema it owns, without changing the body or privileges.
        sql("CREATE ROLE pe_sql26_fixture_owner; CREATE SCHEMA pe_sql26_fixture; "
            "CREATE SCHEMA pe_sql26_archive AUTHORIZATION pe_sql26_fixture_owner; "
            "GRANT USAGE, CREATE ON SCHEMA pe_sql26_fixture TO pe_sql26_fixture_owner; "
            "SET ROLE pe_sql26_fixture_owner; CREATE FUNCTION pe_sql26_fixture.f() RETURNS integer "
            "LANGUAGE sql SET search_path=pg_catalog AS 'SELECT 1'; RESET ROLE; "
            "REVOKE CREATE ON SCHEMA pe_sql26_fixture FROM pe_sql26_fixture_owner;")
        fixture_def = sql("SELECT pg_get_functiondef('pe_sql26_fixture.f()'::regprocedure);")
        sql("SET ROLE pe_sql26_fixture_owner; ALTER FUNCTION pe_sql26_fixture.f() "
            "SET SCHEMA pe_sql26_archive; RESET ROLE;")
        moved_def = sql("SELECT pg_get_functiondef('pe_sql26_archive.f()'::regprocedure);")
        assert moved_def.replace("CREATE OR REPLACE FUNCTION pe_sql26_archive.f(",
            "CREATE OR REPLACE FUNCTION pe_sql26_fixture.f(", 1) == fixture_def
        sql("DROP FUNCTION pe_sql26_archive.f(); DROP SCHEMA pe_sql26_archive; "
            "DROP SCHEMA pe_sql26_fixture; DROP ROLE pe_sql26_fixture_owner;")

        signatures = [
            "public.pe_forpromotional_claim_source_v1(uuid)",
            "public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)",
            "public.pe_forpromotional_read_source_v1(uuid,integer,integer)",
            "public.pe_forpromotional_complete_source_v1(uuid,text)",
            "public.pe_forpromotional_cycle_begin_daily_v1(text,text)",
            "public.pe_forpromotional_source_table_state_v1(regclass)",
        ]
        # A function changed before the lock must survive a rejected rollback.
        signature = "public.pe_forpromotional_read_source_v1(uuid,integer,integer)"
        original = sql("SELECT pg_get_functiondef(" + literal(signature) + "::regprocedure);") + ";"
        revised = original.replace("invalid source pagination", "synthetic changed pagination")
        assert revised != original
        early = start_function_probe("-- Hold the tables stable", "pe-sql26-function-before")
        try:
            sql(revised)
            sql("REVOKE EXECUTE ON FUNCTION " + signature + " FROM service_role;")
            _, err = early.communicate(timeout=8)
            assert early.returncode != 0 and "function definition or permissions changed" in err, err[-2000:]
            assert sql("SELECT position('synthetic changed pagination' in prosrc)>0 "
                "AND NOT has_function_privilege('service_role',oid,'EXECUTE') FROM pg_proc WHERE oid=" +
                literal(signature) + "::regprocedure;") == "t"
            assert sql("SELECT to_regnamespace('pe_forpromotional_source_v1_archive') IS NULL;") == "t"
            assert sql("SELECT stale_after=interval '36 hours' FROM public.forpromotional_atomic_cycle_state;") == "t"
            assert sql("SELECT count(*) FROM public.forpromotional_atomic_source_snapshot_rows;") == "3"
            assert all(sql("SELECT to_regprocedure(" + literal(sig) + ") IS NOT NULL;") == "t" for sig in signatures)
            assert all(sql("SELECT to_regclass(" + literal("public." + table) + ") IS NOT NULL;") == "t"
                       for table in archive_tables)
        finally:
            if early.poll() is None: early.communicate(timeout=8)
            sql(original)
            sql("GRANT EXECUTE ON FUNCTION " + signature + " TO service_role;")

        # Once fingerprints are checked, function definitions and ACLs must
        # remain locked through the drops. Abort this probe to keep the fixture.
        late = start_function_probe("-- Functions are locked", "pe-sql26-function-after", True)
        try:
            def check_function_lock(sig):
                for change in ("ALTER FUNCTION " + sig + " COST 101;",
                               "GRANT EXECUTE ON FUNCTION " + sig + " TO authenticated;"):
                    sql("BEGIN; SET LOCAL lock_timeout='250ms'; " + change + " ROLLBACK;",
                        expected_error="canceling statement due to lock timeout")
            with ThreadPoolExecutor(max_workers=6) as pool:
                list(pool.map(check_function_lock, signatures))
            sql("BEGIN; SET LOCAL lock_timeout='250ms'; " + revised + " ROLLBACK;",
                expected_error="canceling statement due to lock timeout")
        finally:
            _, err = late.communicate(timeout=8)
            assert late.returncode != 0 and "function probe finished" in err, err[-2000:]
        assert sql("SELECT to_regnamespace('pe_forpromotional_source_v1_archive') IS NULL;") == "t"
        sql("ALTER FUNCTION public.pe_forpromotional_read_source_v1(uuid,integer,integer) COST 101;")
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text(),
            expected_error="function definition or permissions changed")
        sql("ALTER FUNCTION public.pe_forpromotional_read_source_v1(uuid,integer,integer) COST 100;")
        sql("REVOKE EXECUTE ON FUNCTION public.pe_forpromotional_read_source_v1(uuid,integer,integer) FROM service_role;")
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text(),
            expected_error="function definition or permissions changed")
        sql("GRANT EXECUTE ON FUNCTION public.pe_forpromotional_read_source_v1(uuid,integer,integer) TO service_role;")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET stale_after=interval '37 hours';")
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text(),
            expected_error="daily health threshold changed")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET stale_after=interval '36 hours';")
        sql((package / "26_rollback_forpromotional_daily_source_snapshot.sql").read_text())
        assert sql("SELECT stale_after = interval '15 minutes' FROM public.forpromotional_atomic_cycle_state;") == "t"
        assert sql("SELECT count(*) FROM pe_forpromotional_source_v1_archive.forpromotional_atomic_source_snapshot_rows;") == "3"
        assert sql("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
                   "WHERE n.nspname='pe_forpromotional_source_v1_archive';") == "0"
        print(json.dumps({"ok": True, "capture_parity": True, "tamper_rejected": True,
                          "concurrent_cycles": 4, "concurrent_claims": 4, "concurrent_captures": 4,
                          "daily_gate": True, "rollback_archived_evidence": True,
                          "rollback_guards": True, "mixed_fingerprints_rejected": True,
                          "certified_and_activated": True, "completion_idempotent": True,
                          "table_drift_rejected": 19, "concurrent_lock_blocks_rollback": True, "concurrent_grant_rejected": True,
                          "postmove_acl_locks": 8, "function_race_rejected": True,
                          "function_definition_and_acl_locks": 12, "replace_function_blocked": True,
                          "non_superuser_owner": True, "rejected_rollback_atomic": True}))
    finally:
        if started or (data / "postmaster.pid").exists():
            run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")
