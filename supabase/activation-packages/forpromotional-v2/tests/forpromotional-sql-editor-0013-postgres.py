#!/usr/bin/env python3
"""Local-only PostgreSQL 17.6 tests of the ForPromotional SQL Editor wrappers."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

parser=argparse.ArgumentParser()
parser.add_argument("--repo", type=Path)
parser.add_argument("--sql-dir", type=Path)
parser.add_argument("--pg-bin", type=Path, required=True)
args=parser.parse_args()
repo=(args.repo or Path(__file__).resolve().parents[4]).resolve()
pkg=repo/"supabase/activation-packages/forpromotional-v2"
sql_dir=(args.sql_dir or pkg/"sql-editor").resolve()
pg=args.pg_bin.resolve()
sha=lambda b: hashlib.sha256(b).hexdigest()
journal=json.loads((repo/"drizzle/migrations/meta/_journal.json").read_text())["entries"]
# The deployed 0007 differs from the later file in this checkout.
# The applied hash and timestamp come from the confirmed historical ledger.
APPLIED_0007_SHA256="22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca"
LATER_0007_SHA256="4636df6a64d8651e748ef190fa47c17403b7cf09833c947c01685a7a74d357a6"
APPLIED_0007_TIMESTAMP=1791774395037
history=[]
for entry in journal:
    file_hash=sha((repo/"drizzle/migrations"/(entry["tag"]+".sql")).read_bytes())
    if entry["idx"]==7:
        if (entry["tag"]!="0007_catalog_model_public_projection_v1"
            or entry["when"]!=APPLIED_0007_TIMESTAMP or file_hash!=LATER_0007_SHA256):
            raise RuntimeError("Unexpected 0007 checkout or journal version")
        file_hash=APPLIED_0007_SHA256
    history.append((file_hash,entry["when"]))
assert len(history)==14
assert history[7]==(APPLIED_0007_SHA256,APPLIED_0007_TIMESTAMP)
entry14=json.loads((sql_dir/"journal_0014_entry.json").read_text())
history.append((sha((sql_dir/(entry14["tag"]+".sql")).read_bytes()),entry14["when"]))
apply=(sql_dir/"0013_apply_with_drizzle.sql").read_text()
rollback=(sql_dir/"0014_rollback_with_drizzle.sql").read_text()
verify=(sql_dir/"reconcile_history_readonly.sql").read_text()

def literal(s):
    return "'"+str(s).replace("'","''")+"'"

with tempfile.TemporaryDirectory(prefix="pe-editor13-pg-",dir="/tmp") as tmp:
    root=Path(tmp)
    data,sock=root/"data",root/"socket"
    sock.mkdir(mode=0o700)
    env={"HOME":tmp,"PATH":str(pg)+":/usr/bin:/bin","LANG":"C","LC_ALL":"C","PGCONNECT_TIMEOUT":"5"}
    def run(command, text=None, expected=None):
        p=subprocess.run(list(map(str,command)),input=text,text=True,capture_output=True,env=env,timeout=120)
        if expected is not None:
            if p.returncode==0 or expected not in p.stderr:
                raise AssertionError("Expected "+expected+": "+p.stderr[-2000:])
            return ""
        if p.returncode:
            raise RuntimeError(Path(str(command[0])).name+": "+p.stderr[-3000:])
        return p.stdout.strip()
    psql=[pg/"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-h",sock,"-p","5432","-U","postgres","-d","postgres"]
    def sql(s, single=False, expected=None):
        return run(psql+(["-1"] if single else []),s,expected)
    def install(p):
        sql(p.read_text(),single=True)
    def state():
        return json.loads(sql("""SELECT jsonb_build_object(
          'definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',p.proowner,
          'backup',to_jsonb(b),
          'cron',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.jobname),'[]') FROM cron.job c),
          'pricing',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.provider_code),'[]') FROM public.provider_pricing_rules r),
          'policy',(SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.policy_key),'[]') FROM public.pricing_policy_flags f),
          'cycle',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.provider_code),'[]') FROM public.forpromotional_atomic_cycle_state s))
          FROM pg_proc p CROSS JOIN public.forpromotional_atomic_daily_policy_backup b
          WHERE p.oid='public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)'::regprocedure
            AND b.singleton;"""))
    def ledger():
        return json.loads(sql("""SELECT coalesce(jsonb_agg(jsonb_build_array(hash,created_at)
          ORDER BY created_at NULLS FIRST,hash),'[]') FROM drizzle.__drizzle_migrations;"""))
    def expected(n):
        return [list(x) for x in history[:n]]
    def set_0007_hash(old_hash,new_hash):
        changed=sql("UPDATE drizzle.__drizzle_migrations SET hash="+literal(new_hash)+
                    " WHERE created_at="+str(APPLIED_0007_TIMESTAMP)+
                    " AND hash="+literal(old_hash)+" RETURNING hash;")
        assert changed==new_hash
    def check_wrong_0007(stage,operation):
        correct_ledger=expected(stage)
        wrong_ledger=expected(stage)
        wrong_ledger[7][0]=LATER_0007_SHA256
        before=state()
        set_0007_hash(APPLIED_0007_SHA256,LATER_0007_SHA256)
        assert ledger()==wrong_ledger
        sql(operation,expected="Drizzle history does not match")
        sql("BEGIN READ ONLY; "+verify+" COMMIT;",expected="Unrecognized Drizzle history")
        assert state()==before and ledger()==wrong_ledger
        set_0007_hash(LATER_0007_SHA256,APPLIED_0007_SHA256)
        assert state()==before and ledger()==correct_ledger
    started=False
    try:
        run([pg/"initdb","-D",data,"-U","postgres","--auth=trust","--no-locale","-E","UTF8"])
        run([pg/"pg_ctl","-D",data,"-l",root/"postgres.log","-o",
             f"-c listen_addresses='' -c unix_socket_directories={sock} -c unix_socket_permissions=0700","-w","start"])
        started=True
        version=int(sql("SHOW server_version_num;"))
        if version!=170006 or sql("SHOW listen_addresses;")!="":
            raise RuntimeError("PostgreSQL 17.6 with Unix sockets only required")
        print("PostgreSQL",sql("SHOW server_version;"),"socket Unix privado",flush=True)
        install(pkg/"tests/fixtures/forpromotional-cycle-recovery.sql")
        legacy=(pkg/"03_install_policy_disabled.sql").read_text()
        start=legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end=legacy.index("$function$;",start)+len("$function$;")
        sql(legacy[start:end],single=True)
        for name in ("10_install_atomic_staging.sql","10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql"):
            install(pkg/name)
        for tag in ("0011_forpromotional_certification_integrity_v3_apply",
                    "0012_forpromotional_daily_source_snapshot_apply"):
            install(repo/"drizzle/migrations"/(tag+".sql"))
        sql("CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations "
            "(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);")
        rows=",".join(f"({7+i*17},{literal(h)},{t})" for i,(h,t) in enumerate(history[:13]))
        sql("INSERT INTO drizzle.__drizzle_migrations(id,hash,created_at) VALUES "+rows+"; "
            "SELECT setval('drizzle.__drizzle_migrations_id_seq',900,true);")
        assert ledger()==expected(13)
        original=state()
        sql("BEGIN READ ONLY; "+verify+" COMMIT;")
        check_wrong_0007(13,apply)
        print("PASS rechazo del hash posterior de 0007 antes del avance",flush=True)
        # A history conflict or an active cycle must leave all state unchanged.
        sql("UPDATE drizzle.__drizzle_migrations SET hash='bad' WHERE id=7;")
        sql(apply,expected="Drizzle history does not match")
        sql("UPDATE drizzle.__drizzle_migrations SET hash="+literal(history[0][0])+" WHERE id=7;")
        sql("INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ("+
            literal(history[0][0])+","+str(history[0][1])+");")
        sql(apply,expected="Drizzle history does not match")
        sql("DELETE FROM drizzle.__drizzle_migrations WHERE id=901;")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true;")
        sql(apply,expected="pause automatic cycle")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false;")
        assert state()==original and ledger()==expected(13)
        damaged=apply.replace("-- 0013 — Materialize V3 variant hashes once during source capture.",
                              "-- 0013 — altered payload for test.",1)
        assert damaged!=apply
        sql(damaged,expected="Migration payload SHA-256 mismatch")
        assert state()==original and ledger()==expected(13)
        # An editor role lacking INSERT must fail before touching the function.
        sql("CREATE ROLE pe_no_insert; GRANT USAGE ON SCHEMA drizzle TO pe_no_insert; "
            "GRANT SELECT ON drizzle.__drizzle_migrations TO pe_no_insert;")
        sql("SET ROLE pe_no_insert; "+apply,expected="Editor role cannot read and insert")
        # An RLS-filtered ledger must fail closed, including with a non-superuser.
        sql("CREATE ROLE pe_filtered; GRANT USAGE ON SCHEMA drizzle TO pe_filtered; "
            "GRANT SELECT,INSERT,UPDATE ON drizzle.__drizzle_migrations TO pe_filtered; "
            "GRANT USAGE ON SEQUENCE drizzle.__drizzle_migrations_id_seq TO pe_filtered; "
            "ALTER TABLE drizzle.__drizzle_migrations ENABLE ROW LEVEL SECURITY; "
            "CREATE POLICY filtered ON drizzle.__drizzle_migrations USING(false) WITH CHECK(false);")
        sql("SET ROLE pe_filtered; "+apply,expected="row-level security")
        sql("DROP POLICY filtered ON drizzle.__drizzle_migrations; "
            "ALTER TABLE drizzle.__drizzle_migrations DISABLE ROW LEVEL SECURITY;")
        assert state()==original and ledger()==expected(13)
        # Force a failure after the migration DDL, on the ledger insert.
        sql("""CREATE FUNCTION public.pe_test_ledger_fail() RETURNS trigger LANGUAGE plpgsql AS $f$
              BEGIN RAISE EXCEPTION 'synthetic ledger failure'; END $f$;
              CREATE TRIGGER pe_test_ledger_fail AFTER INSERT ON drizzle.__drizzle_migrations
              FOR EACH ROW EXECUTE FUNCTION public.pe_test_ledger_fail();""")
        sql(apply,expected="synthetic ledger failure")
        assert state()==original and ledger()==expected(13)
        sql("DROP TRIGGER pe_test_ledger_fail ON drizzle.__drizzle_migrations;")
        # Execute each wrapper as one standalone statement, using psql autocommit.
        sql(apply)
        optimized=state()
        assert optimized["definition"]!=original["definition"]
        assert optimized["acl"]==original["acl"] and optimized["owner"]==original["owner"]
        assert all(optimized[k]==original[k] for k in ("cron","pricing","policy","cycle"))
        assert ledger()==expected(14)
        sql("BEGIN READ ONLY; "+verify+" COMMIT;")
        sql(apply,expected="Drizzle history does not match")
        assert state()==optimized and ledger()==expected(14)
        check_wrong_0007(14,rollback)
        print("PASS rechazo del hash posterior de 0007 antes de la reversión",flush=True)
        sql("CREATE TRIGGER pe_test_ledger_fail AFTER INSERT ON drizzle.__drizzle_migrations "
            "FOR EACH ROW EXECUTE FUNCTION public.pe_test_ledger_fail();")
        sql(rollback,expected="synthetic ledger failure")
        assert state()==optimized and ledger()==expected(14)
        sql("DROP TRIGGER pe_test_ledger_fail ON drizzle.__drizzle_migrations;")
        sql(rollback)
        assert state()==original and ledger()==expected(15)
        sql("BEGIN READ ONLY; "+verify+" COMMIT;")
        sql(rollback,expected="Drizzle history does not match")
        assert state()==original and ledger()==expected(15)
        print("PASS avance, reversión compensatoria 0014, historial íntegro, RLS, permisos y fallos atómicos",flush=True)
    finally:
        if started or (data/"postmaster.pid").exists():
            run([pg/"pg_ctl","-D",data,"-m","immediate","-w","stop"])
