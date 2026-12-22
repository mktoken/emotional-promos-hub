#!/usr/bin/env python3
"""Exercise the SQL Editor wrappers in a fresh socket-only PostgreSQL 17.6."""
import argparse, hashlib, json, os, re, shutil, subprocess, tempfile
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument("--repo",type=Path,required=True)
p.add_argument("--pg-bin",type=Path,required=True)
p.add_argument("--editor-dir",type=Path,required=True)
p.add_argument("--out",type=Path,required=True)
a=p.parse_args()
repo=a.repo.resolve();pg=a.pg_bin.resolve();editor=a.editor_dir.resolve()
pkg=repo/"supabase/activation-packages/forpromotional-v2"
apply=(editor/"0014_capture_batches_apply_with_drizzle.sql").read_text()
undo=(editor/"0015_capture_batches_rollback_with_drizzle.sql").read_text()
reconcile=(editor/"reconcile_capture_batches_readonly.sql").read_text()
history=json.loads(re.search(r'v_before constant jsonb := \$pe_history\$(.*?)\$pe_history\$',apply).group(1))
assert len(history)==14 and history[7]==["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"]
sha=lambda b:hashlib.sha256(b).hexdigest()
def lit(s):return "'"+str(s).replace("'","''")+"'"
def command(args,env,input=None,expected=None):
    r=subprocess.run(list(map(str,args)),input=input,text=True,capture_output=True,env=env,timeout=300)
    if expected:
        if not r.returncode or expected not in r.stderr: raise AssertionError((expected,r.stderr[-3000:]))
    elif r.returncode: raise RuntimeError(Path(str(args[0])).name+": "+r.stderr[-4000:])
    return r.stdout.strip()
with tempfile.TemporaryDirectory(prefix="pe-editor-batches-",dir="/tmp") as td:
    root=Path(td);data=root/"data";sock=root/"socket";sock.mkdir(mode=0o700)
    env={"HOME":td,"PATH":str(pg)+":/usr/local/bin:/usr/bin:/bin","LANG":"C","LC_ALL":"C"}
    psql=[pg/"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-h",sock,"-p","5432","-U","postgres","-d","postgres"]
    def sql(s,expected=None):return command(psql,env,s,expected)
    def obj(s):return json.loads(sql(s))
    def state():
        return obj("""SELECT jsonb_build_object(
          'ledger',(SELECT coalesce(jsonb_agg(jsonb_build_array(hash,created_at::text) ORDER BY created_at,hash),'[]')
                    FROM drizzle.__drizzle_migrations),
          'session',to_regclass('public.forpromotional_atomic_capture_v2_sessions') IS NOT NULL,
          'archive',to_regnamespace('pe_forpromotional_capture_v2_archive') IS NOT NULL,
          'abort',to_regprocedure('public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)') IS NOT NULL,
          'cron',(SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY jobname),'[]') FROM cron.job j),
          'rules',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY provider_code),'[]') FROM public.provider_pricing_rules r),
          'flags',(SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY policy_key),'[]') FROM public.pricing_policy_flags f),
          'cycle',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY provider_code),'[]') FROM public.forpromotional_atomic_cycle_state c)
        );""")
    started=False
    try:
        command([pg/"initdb","-D",data,"-U","postgres","--auth=trust","--no-locale","-E","UTF8"],env)
        command([pg/"pg_ctl","-D",data,"-l",root/"postgres.log","-o",
          f"-c listen_addresses='' -c unix_socket_directories={sock} -c unix_socket_permissions=0700","-w","start"],env)
        started=True
        assert sql("SHOW server_version_num;")=="170006" and sql("SHOW listen_addresses;")==""
        sql((pkg/"tests/fixtures/forpromotional-cycle-recovery.sql").read_text())
        legacy=(pkg/"03_install_policy_disabled.sql").read_text()
        start=legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end=legacy.index("$function$;",start)+len("$function$;")
        sql(legacy[start:end])
        for name in ("10_install_atomic_staging.sql","10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql"):
            sql((pkg/name).read_text())
        for name in ("0011_forpromotional_certification_integrity_v3_apply.sql",
                     "0012_forpromotional_daily_source_snapshot_apply.sql","0013_forpromotional_capture_hash_once.sql"):
            sql((repo/"drizzle/migrations"/name).read_text())
        sql("CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations"
            "(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);")
        rows=",".join(f"({7+i*17},{lit(h)},{t})" for i,(h,t) in enumerate(history))
        sql("INSERT INTO drizzle.__drizzle_migrations(id,hash,created_at) VALUES "+rows+
            "; SELECT setval('drizzle.__drizzle_migrations_id_seq',900,true);")
        original=state()
        assert sql("BEGIN READ ONLY; "+reconcile+" COMMIT;").startswith("PASS|0013|14|")
        # The later checkout hash of 0007 must not be accepted.
        sql("UPDATE drizzle.__drizzle_migrations SET hash='4636df6a64d8651e748ef190fa47c17403b7cf09833c947c01685a7a74d357a6' WHERE created_at=1791774395037;")
        sql(apply,"Drizzle history does not match")
        assert sql("BEGIN READ ONLY; "+reconcile+" COMMIT;").startswith("STOP|UNKNOWN|")
        sql("UPDATE drizzle.__drizzle_migrations SET hash="+lit(history[7][0])+" WHERE created_at=1791774395037;")
        assert state()==original
        sql("CREATE ROLE pe_no_insert; GRANT USAGE ON SCHEMA drizzle TO pe_no_insert;"
            "GRANT SELECT ON drizzle.__drizzle_migrations TO pe_no_insert;")
        sql("SET ROLE pe_no_insert; "+apply,"Editor role cannot read and insert")
        sql("CREATE ROLE pe_filtered; GRANT USAGE ON SCHEMA drizzle TO pe_filtered;"
            "GRANT SELECT,INSERT,UPDATE ON drizzle.__drizzle_migrations TO pe_filtered;"
            "GRANT USAGE ON SEQUENCE drizzle.__drizzle_migrations_id_seq TO pe_filtered;"
            "ALTER TABLE drizzle.__drizzle_migrations ENABLE ROW LEVEL SECURITY;"
            "CREATE POLICY filtered ON drizzle.__drizzle_migrations USING(false) WITH CHECK(false);")
        sql("SET ROLE pe_filtered; "+apply,"row-level security")
        sql("DROP POLICY filtered ON drizzle.__drizzle_migrations; ALTER TABLE drizzle.__drizzle_migrations DISABLE ROW LEVEL SECURITY;")
        assert state()==original
        damaged=apply.replace("-- 0014 — Bounded ForPromotional source capture.","-- altered locally.",1)
        assert damaged!=apply
        sql(damaged,"Migration payload SHA-256 mismatch")
        assert state()==original
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true;")
        sql(apply,"pause automatic cycle")
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false;")
        assert state()==original
        # A ledger insert failure must roll back all preceding DDL.
        sql("""CREATE FUNCTION drizzle.reject_insert() RETURNS trigger LANGUAGE plpgsql AS $f$
              BEGIN RAISE EXCEPTION 'injected ledger failure'; END $f$;
              CREATE TRIGGER reject_insert BEFORE INSERT ON drizzle.__drizzle_migrations
              FOR EACH ROW EXECUTE FUNCTION drizzle.reject_insert();""")
        sql(apply,"injected ledger failure")
        assert state()==original
        sql("DROP TRIGGER reject_insert ON drizzle.__drizzle_migrations; DROP FUNCTION drizzle.reject_insert();")
        sql(apply); forward=state()
        assert forward["session"] and forward["abort"] and not forward["archive"] and len(forward["ledger"])==15
        assert sql("SELECT has_function_privilege('service_role','public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)','EXECUTE') "
                   "AND NOT has_function_privilege('authenticated','public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)','EXECUTE');")=="t"
        assert forward["ledger"][-1]==[sha((repo/"drizzle/migrations/0014_forpromotional_capture_batches.sql").read_bytes()),"1797865200000"]
        for k in ("cron","rules","flags","cycle"):assert forward[k]==original[k],k
        visible=sql("BEGIN READ ONLY; "+reconcile+" COMMIT;")
        assert visible.startswith("PASS|0014|15|") and visible.split("|")[7:13]==["t"]*6,visible
        sql(apply,"Drizzle history does not match")
        assert state()==forward
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true;")
        begin=obj("SELECT public.pe_forpromotional_cycle_begin_v1('editor-test','local');")
        cid=begin["candidate_id"];rid=begin["run_id"]
        sql(undo,"pause automatic cycle")
        # Stage a real session and one verified batch, then close it using the new RPC.
        js="""import {reconcileForPromotionalItems,buildForPromotionalSnapshot} from 'FILE';
        const raw=Array.from({length:201},(_,j)=>{let i=j+1,s=String(i).padStart(6,'0');return {
          id_articulo:'TEST'+s,id_artd:'D'+s,modelo:'MODELO '+s,color:'AZUL',talla:'',
          precio:100,precio_desc:75,opc_promo:'N',opc_unico:'N',inventario:42}});
        const r=reconcileForPromotionalItems(raw);const m=await buildForPromotionalSnapshot(r);
        console.log(JSON.stringify({records:r.variants.flatMap(v=>v.sourceItems),manifest:m.variants,fingerprint:m.fingerprint}));"""
        uri=(pkg/"functions/_shared/forpromotional-reconciliation.ts").as_uri()
        payload=json.loads(command([shutil.which("node"),"--experimental-strip-types","--input-type=module","-e",
                                    js.replace("FILE",uri)],env))
        claim=obj("SELECT public.pe_forpromotional_claim_source_v1("+lit(cid)+"::uuid);")["claim_id"]
        j=lambda x:lit(json.dumps(x,separators=(",",":")))+"::jsonb"
        base=lit(cid)+"::uuid,"+lit(claim)+"::uuid,"+lit(payload["fingerprint"])
        sql("SELECT public.pe_forpromotional_capture_begin_v2("+base+",201,"+j(payload["manifest"])+");")
        sql("SELECT public.pe_forpromotional_capture_batch_v2("+base+",0,"+j(payload["records"][:200])+");")
        abort="SELECT public.pe_forpromotional_abort_candidate_v2("+lit(rid)+"::uuid,"+lit(cid)+"::uuid,'{}','local interruption');"
        receipt=obj(abort);assert receipt["generation_status"]=="failed" and not receipt["idempotent"]
        assert obj(abort)["idempotent"]
        sql("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false;")
        before_undo=state()
        sig="public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)"
        definition=sql("SELECT pg_get_functiondef("+lit(sig)+"::regprocedure);")
        sql("ALTER FUNCTION "+sig+" SET search_path=public;")
        sql(undo,"definition or permissions changed")
        assert state()==before_undo
        sql(definition+";")
        recovery_sig="public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)"
        recovery_def=sql("SELECT pg_get_functiondef("+lit(recovery_sig)+"::regprocedure);")
        sql("ALTER FUNCTION "+recovery_sig+" SET search_path=public;")
        sql(undo,"definition or permissions changed")
        assert state()==before_undo
        sql(recovery_def+";")
        sql("GRANT EXECUTE ON FUNCTION "+recovery_sig+" TO service_role;")
        sql(undo,"definition or permissions changed")
        assert state()==before_undo
        sql("REVOKE EXECUTE ON FUNCTION "+recovery_sig+" FROM service_role;")
        sql("GRANT EXECUTE ON FUNCTION "+sig+" TO authenticated;")
        sql(undo,"definition or permissions changed")
        assert state()==before_undo
        sql("REVOKE EXECUTE ON FUNCTION "+sig+" FROM authenticated;")
        sql("""CREATE FUNCTION drizzle.reject_insert() RETURNS trigger LANGUAGE plpgsql AS $f$
              BEGIN RAISE EXCEPTION 'injected ledger failure'; END $f$;
              CREATE TRIGGER reject_insert BEFORE INSERT ON drizzle.__drizzle_migrations
              FOR EACH ROW EXECUTE FUNCTION drizzle.reject_insert();""")
        sql(undo,"injected ledger failure")
        assert state()==before_undo
        sql("DROP TRIGGER reject_insert ON drizzle.__drizzle_migrations; DROP FUNCTION drizzle.reject_insert();")
        sql(undo); rolled=state()
        assert rolled["archive"] and not rolled["session"] and not rolled["abort"] and len(rolled["ledger"])==16
        assert rolled["ledger"][-1]==[sha((pkg/"recovery/0015_forpromotional_capture_batches_rollback.sql").read_bytes()),"1797865260000"]
        for k in ("cron","rules","flags","cycle"):assert rolled[k]==before_undo[k],k
        assert sql("SELECT count(*) FROM pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_rows "
                   "WHERE candidate_id="+lit(cid)+"::uuid;")=="200"
        assert sql("BEGIN READ ONLY; "+reconcile+" COMMIT;").startswith("PASS|0015|16|")
        sql(undo,"Drizzle history does not match")
        assert state()==rolled
        report={"postgres":"17.6","apply":"PASS","rollback":"PASS","history":"14 -> 15 -> 16",
                "historical_hash_0007":"rejected later hash","atomic_ledger_failure":"PASS both stages",
                "rls_and_role":"PASS","repeat_and_drift":"PASS","active_blocked":"PASS",
                "archived_partial_rows":200,"cron_pricing_policy_preserved":True,"visible_reconciliation":"PASS",
                "recovery_owner_only_and_drift":"PASS",
                "payload_sha256":[forward["ledger"][-1][0],rolled["ledger"][-1][0]]}
        a.out.write_text(json.dumps(report,indent=2)+"\n");print(json.dumps(report),flush=True)
    finally:
        if started or (data/"postmaster.pid").exists():
            command([pg/"pg_ctl","-D",data,"-m","immediate","-w","stop"],env)
