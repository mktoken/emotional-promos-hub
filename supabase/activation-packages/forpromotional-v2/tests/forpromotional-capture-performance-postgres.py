#!/usr/bin/env python3
"""Benchmark and regression tests using a fresh Unix-socket-only PostgreSQL 17.6."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import statistics
from threading import Barrier
import subprocess
import tempfile
import time

parser = argparse.ArgumentParser()
parser.add_argument("--repo", type=Path, default=None)
parser.add_argument("--pg-bin", type=Path, default=Path(shutil.which("initdb") or "").parent)
parser.add_argument("--runs", type=int, default=3)
parser.add_argument("--extra-fields", type=int, default=12)
parser.add_argument("--budget-ms", type=int, default=2200, help="Identical experimental timeout for both versions")
args = parser.parse_args()
if args.runs < 1 or args.extra_fields < 0 or args.budget_ms <= 0:
    raise SystemExit("Invalid benchmark parameters")
repo = (args.repo or Path(__file__).resolve().parents[4]).resolve()
pkg = repo / "supabase/activation-packages/forpromotional-v2"
migrations = repo / "drizzle/migrations"
pg = args.pg_bin.resolve()
for name in ("initdb", "pg_ctl", "psql"):
    if not (pg / name).is_file():
        raise SystemExit("PostgreSQL binaries missing: " + str(pg / name))
node = shutil.which("node")
if not node:
    raise SystemExit("Node 24 is required")

def literal(value):
    return "'" + str(value).replace("'", "''") + "'"

def json_sql(value):
    return literal(json.dumps(value, ensure_ascii=True, separators=(",", ":"))) + "::jsonb"

def execute(command, env, text=None, expected_error=None, timeout=150):
    process = subprocess.run(list(map(str, command)), input=text, text=True, capture_output=True,
                             env=env, timeout=timeout)
    if expected_error is not None:
        if process.returncode == 0 or expected_error not in process.stderr:
            raise AssertionError("Expected rejection " + expected_error + ": " + process.stderr[-2500:])
        return ""
    if process.returncode:
        raise RuntimeError(Path(str(command[0])).name + ": " + process.stderr[-3500:])
    return process.stdout.strip()

records = [{"id_articulo": f"TEST{i:06d}", "id_artd": f"D{i:06d}", "modelo": f"MODELO {i:06d}",
            "color": ("AZUL", "NEGRO", "ROJO")[i % 3], "talla": "", "precio": 100,
            "precio_desc": 75, "opc_promo": "N", "opc_unico": "N", "inventario": 42,
            **{f"campo_{k}": {"valor": f"synthetic-{i}-{k}", "activo": True}
               for k in range(args.extra_fields)}}
           for i in range(4083)]
records += [dict(records[i]) for i in range(167)]

with tempfile.TemporaryDirectory(prefix="pe-capture-pg-", dir="/tmp") as temp:
    root = Path(temp)
    data, sock = root / "data", root / "socket"
    sock.mkdir(mode=0o700)
    env = {"HOME": temp, "PATH": str(pg) + ":/usr/bin:/bin", "LANG": "C",
           "LC_ALL": "C", "PGCONNECT_TIMEOUT": "5"}
    script = """
      import { readFileSync } from 'node:fs';
      const m = await import(process.argv[1]);
      const result = m.reconcileForPromotionalItems(JSON.parse(readFileSync(0, 'utf8')));
      process.stdout.write(JSON.stringify(await m.buildForPromotionalSnapshot(result)));
    """
    snapshot = json.loads(execute([node, "--experimental-strip-types", "--input-type=module", "-e",
                                    script, (pkg / "functions/_shared/forpromotional-reconciliation.ts").as_uri()],
                                   env, json.dumps(records)))
    assert snapshot["fingerprintVersion"] == 3 and len(snapshot["variants"]) == 4083
    assert sum(v["api_occurrences"] for v in snapshot["variants"]) == 4250
    psql = [pg / "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", sock, "-p", "5432",
            "-U", "postgres", "-d", "postgres"]

    def sql(statement, single=False, expected_error=None):
        return execute(psql + (["-1"] if single else []), env, statement, expected_error)

    def query(statement):
        return json.loads(sql(statement))

    def install(path):
        sql(path.read_text(), single=True)

    def signature_state():
        return query("""SELECT jsonb_build_object('definition',pg_get_functiondef(p.oid),
                   'acl',p.proacl::text,'owner',p.proowner,
                   'evidence',b.function_hashes->>'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)')
              FROM pg_proc p CROSS JOIN public.forpromotional_atomic_daily_policy_backup b
              WHERE p.oid='public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)'::regprocedure
                AND b.singleton;""")

    def pause_cycle(candidate, run):
        sql(f"""UPDATE public.forpromotional_atomic_candidates SET status='failed' WHERE id={literal(candidate)}::uuid;
          SELECT public.pe_forpromotional_cycle_finish_v1({literal(run)}::uuid,'failed','{{}}','local benchmark');
          UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false,status='disabled'
            WHERE provider_code='forpromotional';""")

    def begin_cycle(key):
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true,status='idle' WHERE provider_code='forpromotional';")
        cycle = query(f"SELECT public.pe_forpromotional_cycle_begin_v1({literal(key)},'local-test');")
        candidate, run = cycle["candidate_id"], cycle["run_id"]
        claim = query(f"SELECT public.pe_forpromotional_claim_source_v1({literal(candidate)}::uuid);")["claim_id"]
        return candidate, run, claim

    def capture(candidate, claim, payload="records", manifest="manifest", fingerprint="fingerprint"):
        return (f"SELECT public.pe_forpromotional_capture_source_v1({literal(candidate)}::uuid,"
                f"{literal(claim)}::uuid,{fingerprint},{payload},{manifest}) FROM public.pe_bench_payload;")

    def measure(label, statement):
        result, temp_blocks = [], []
        for _ in range(args.runs):
            plan = json.loads(sql("BEGIN; SET LOCAL track_functions='none'; SET LOCAL statement_timeout='120s'; "
                                  "SET LOCAL ROLE service_role; EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) "
                                  + statement + " ROLLBACK;"))[0]
            result.append(round(plan["Execution Time"], 3))
            temp_blocks.append(plan["Plan"].get("Temp Written Blocks", 0))
        print(label, "db_ms", result, "median_ms", round(statistics.median(result), 3),
              "temp_written_blocks", temp_blocks, flush=True)
        if label == "0013" and any(ms > args.budget_ms for ms in result):
            raise AssertionError(f"0013 exceeded the experimental budget of {args.budget_ms} ms: {result}")
        return result

    started = False
    try:
        execute([pg / "initdb", "-D", data, "-U", "postgres", "--auth=trust", "--no-locale", "-E", "UTF8"], env)
        opts = f"-c listen_addresses='' -c unix_socket_directories={sock} -c unix_socket_permissions=0700 -c track_functions=all"
        execute([pg / "pg_ctl", "-D", data, "-l", root / "postgres.log", "-o", opts, "-w", "start"], env)
        started = True
        version = int(sql("SHOW server_version_num;"))
        if version != 170006 or sql("SHOW listen_addresses;") != "":
            raise RuntimeError("This test requires PostgreSQL 17.6 with Unix sockets only")
        print("PostgreSQL", sql("SHOW server_version;"), "socket Unix privado", flush=True)
        install(pkg / "tests/fixtures/forpromotional-cycle-recovery.sql")
        legacy = (pkg / "03_install_policy_disabled.sql").read_text()
        start = legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end = legacy.index("$function$;", start) + len("$function$;")
        sql(legacy[start:end], single=True)
        for name in ("10_install_atomic_staging.sql", "10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql"):
            install(pkg / name)
        install(migrations / "0011_forpromotional_certification_integrity_v3_apply.sql")
        install(migrations / "0012_forpromotional_daily_source_snapshot_apply.sql")
        forward = (migrations / "0013_forpromotional_capture_hash_once.sql").read_text()
        rollback = (pkg / "recovery/0013_forpromotional_capture_hash_once_rollback.sql").read_text()
        original_state = signature_state()
        sql("CREATE TABLE public.pe_bench_payload(records jsonb,manifest jsonb,fingerprint text); "
            "GRANT SELECT ON public.pe_bench_payload TO service_role;")
        sql(f"INSERT INTO public.pe_bench_payload VALUES ({json_sql(records)},"
            f"{json_sql(snapshot['variants'])},{literal(snapshot['fingerprint'])});")
        print("Datos", len(records), "variantes", len(snapshot["variants"]), "duplicados", 167,
              "campos_adicionales", args.extra_fields, "huella", snapshot["fingerprint"], flush=True)

        def exercise(label, candidate, claim):
            statement = capture(candidate, claim)
            measure(label, statement)
            if args.budget_ms:
                try:
                    sql(f"BEGIN; SET LOCAL track_functions='none'; SET LOCAL statement_timeout='{args.budget_ms}ms'; SET LOCAL ROLE service_role; "
                        + statement + " ROLLBACK;")
                    budget_result = "completed"
                except RuntimeError as error:
                    if "canceling statement due to statement timeout" not in str(error):
                        raise
                    budget_result = "statement_timeout"
                    if label == "0013":
                        raise AssertionError(f"0013 exceeded the experimental budget of {args.budget_ms} ms") from error
                print(label, "presupuesto_de_prueba_ms", args.budget_ms, budget_result, flush=True)
            # No write may survive a rejected first capture.
            sql("SET ROLE service_role; " + capture(candidate, claim,
                payload="jsonb_set(records,'{0,precio_desc}','1'::jsonb)"),
                expected_error="raw source does not match V3 manifest")
            sql("SET ROLE service_role; " + capture(candidate, claim,
                manifest="jsonb_set(manifest,'{0,variant_hash}',to_jsonb(repeat('0',64)))"),
                expected_error="snapshot manifest does not match fingerprint or counts")
            assert sql(f"""SELECT
              (SELECT api_expected_source_fingerprint IS NULL FROM public.forpromotional_atomic_candidates WHERE id={literal(candidate)}::uuid)
              AND NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id={literal(candidate)}::uuid)
              AND NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_snapshot_variants WHERE candidate_id={literal(candidate)}::uuid);""") == "t"
            sql("SELECT pg_stat_reset();")
            if label == "0013":
                barrier = Barrier(2)
                def first_capture(_):
                    barrier.wait(timeout=10)
                    return query("SET ROLE service_role; " + statement)
                with ThreadPoolExecutor(max_workers=2) as pool:
                    results = list(pool.map(first_capture, range(2)))
                assert sorted(r["idempotent"] for r in results) == [False, True]
                assert all(r["ok"] for r in results)
            else:
                result = query("SET ROLE service_role; " + statement)
                assert result == {"ok": True, "idempotent": False}
            stats = query("""SELECT coalesce(jsonb_object_agg(funcname,
                   jsonb_build_object('calls',calls,'total_ms',round(total_time::numeric,2))),'{}'::jsonb)
                FROM pg_stat_user_functions WHERE funcname IN
                  ('pe_forpromotional_variant_hash_v3','pe_forpromotional_canonical_json_v3',
                   'pe_forpromotional_capture_source_v1');""")
            print(label, "funciones", json.dumps(stats, separators=(",", ":")), flush=True)
            calls = stats["pe_forpromotional_variant_hash_v3"]["calls"]
            assert calls >= 4083 if label == "0012" else calls == 4083
            with ThreadPoolExecutor(max_workers=2) as pool:
                retries = list(pool.map(lambda _: query("SET ROLE service_role; " + statement), range(2)))
            assert all(r["idempotent"] is True for r in retries)
            sql("SET ROLE service_role; " + capture(candidate, claim, fingerprint="repeat('0',64)"),
                expected_error="source capture differs from existing snapshot")
            sql("SET ROLE authenticated; SELECT public.pe_forpromotional_capture_source_v1(NULL,NULL,NULL,NULL,NULL);",
                expected_error="permission denied for function")
            counts = query(f"""SELECT jsonb_build_object('rows',count(*),'records',sum(jsonb_array_length(source_items)))
              FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id={literal(candidate)}::uuid;""")
            assert counts == {"rows": 4083, "records": 4250}
            mismatch = sql(f"""WITH actual AS MATERIALIZED (
                SELECT s.variant_key, jsonb_array_length(s.source_items) AS occurrences,
                  public.pe_forpromotional_variant_hash_v3(s.variant_key,s.source_items) AS hash
                FROM public.forpromotional_atomic_source_snapshot_rows s WHERE s.candidate_id={literal(candidate)}::uuid)
              SELECT count(*) FROM actual a FULL JOIN public.forpromotional_atomic_snapshot_variants m
                ON m.candidate_id={literal(candidate)}::uuid AND m.variant_key=a.variant_key
              WHERE (a.variant_key IS NOT NULL OR m.candidate_id={literal(candidate)}::uuid)
                AND (a.variant_key IS NULL OR m.variant_key IS NULL OR a.occurrences <> m.api_occurrences OR a.hash <> m.variant_hash);""")
            assert mismatch == "0", mismatch
            page = query(f"SET ROLE service_role; SELECT public.pe_forpromotional_read_source_v1({literal(candidate)}::uuid,4000,200);")
            assert page["source_fingerprint"] == snapshot["fingerprint"] and page["page_variant_count"] == 83
            print(label, "PASS evidencia, huellas, reintentos, rechazo y paginación", flush=True)

        candidate, run, claim = begin_cycle("baseline")
        sql(forward, expected_error="pause automatic cycle and close unfinished candidates")
        assert signature_state() == original_state
        exercise("0012", candidate, claim)
        pause_cycle(candidate, run)
        for drift in (
            "ALTER FUNCTION public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb) SET search_path=public;",
            "GRANT EXECUTE ON FUNCTION public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb) TO authenticated;",
        ):
            sql("BEGIN; " + drift + "\n" + forward + " COMMIT;", expected_error="capture function definition or permissions changed")
            assert signature_state() == original_state
        injected = forward.replace("  SELECT pg_get_functiondef(p.oid), p.prosrc, p.proacl::text, p.proowner\n    INTO v_after_definition",
                                   "  RAISE EXCEPTION 'synthetic post-replacement failure';\n"
                                   "  SELECT pg_get_functiondef(p.oid), p.prosrc, p.proacl::text, p.proowner\n    INTO v_after_definition", 1)
        assert injected != forward
        sql(injected, expected_error="synthetic post-replacement failure")
        assert signature_state() == original_state
        assert sql("SELECT to_regprocedure('public.pe_forpromotional_capture_source_v1_0013_guard(uuid,uuid,text,jsonb,jsonb)') IS NULL;") == "t"
        assert sql("SET search_path TO public, pg_catalog; " + forward +
                   " SELECT current_setting('search_path');", single=True) == "public, pg_catalog"
        optimized_state = signature_state()
        assert optimized_state["acl"] == original_state["acl"] and optimized_state["owner"] == original_state["owner"]
        assert optimized_state["evidence"] != original_state["evidence"]
        sql(forward, expected_error="capture function definition or permissions changed")
        candidate2, run2, claim2 = begin_cycle("optimized")
        exercise("0013", candidate2, claim2)
        sql(rollback, expected_error="pause automatic cycle and close unfinished candidates")
        pause_cycle(candidate2, run2)
        sql("BEGIN; GRANT EXECUTE ON FUNCTION public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb) TO authenticated; "
            + rollback + " COMMIT;", expected_error="capture function definition or permissions changed")
        assert signature_state() == optimized_state
        sql(rollback, single=True)
        assert signature_state() == original_state
        assert sql("SELECT count(*) FROM public.forpromotional_atomic_source_snapshots;") == "2"
        sql(rollback, expected_error="capture function definition or permissions changed")
        # Reapply, then check the pre-existing 0012 rollback and preserved evidence.
        sql(forward, single=True)
        install(pkg / "26_rollback_forpromotional_daily_source_snapshot.sql")
        assert sql("SELECT count(*) FROM pe_forpromotional_source_v1_archive.forpromotional_atomic_source_snapshots;") == "2"
        assert sql("SELECT sum(jsonb_array_length(source_items)) FROM pe_forpromotional_source_v1_archive.forpromotional_atomic_source_snapshot_rows;") == "8500"
        print("PASS bloqueo, permisos, fallo atómico, repetición, reversión 0013 y reversión 0012 con evidencia", flush=True)
    finally:
        if started or (data / "postmaster.pid").exists():
            execute([pg / "pg_ctl", "-D", data, "-m", "immediate", "-w", "stop"], env)
