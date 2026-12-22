#!/usr/bin/env python3
"""ForPromotional capture profiler. Disposable local PostgreSQL and HTTP only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, ProxyHandler

p = argparse.ArgumentParser()
p.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[4])
p.add_argument("--pg-bin", type=Path, required=True)
p.add_argument("--postgrest", type=Path, required=True)
p.add_argument("--out", type=Path)
p.add_argument("--migration", type=Path)
p.add_argument("--rollback", type=Path)
args = p.parse_args()
http_open = build_opener(ProxyHandler({})).open
repo = args.repo.resolve()
pkg = repo / "supabase/activation-packages/forpromotional-v2"
mig = repo / "drizzle/migrations"
migration = args.migration or mig / "0014_forpromotional_capture_batches.sql"
rollback = args.rollback or pkg / "recovery/0015_forpromotional_capture_batches_rollback.sql"
if not args.rollback:
    next_entry=json.loads((pkg/"recovery/journal_0015_capture_batches_rollback.json").read_text())
    current_entry=json.loads((repo/"drizzle/migrations/meta/_journal.json").read_text())["entries"][-1]
    assert next_entry["idx"]==current_entry["idx"]+1 and next_entry["when"]>current_entry["when"]
    assert next_entry["tag"]==rollback.stem
pg = args.pg_bin.resolve()
postgrest = args.postgrest.resolve()
node = shutil.which("node")
if not node:
    raise SystemExit("Node is required")

def lit(v):
    return "'" + str(v).replace("'", "''") + "'"

def jsql(v):
    return lit(json.dumps(v, ensure_ascii=True, separators=(",", ":"))) + "::jsonb"

def run(cmd, env, stdin=None, allow_error=False):
    r = subprocess.run(list(map(str, cmd)), input=stdin, text=True, capture_output=True,
                       env=env, timeout=240)
    if r.returncode and not allow_error:
        raise RuntimeError(Path(str(cmd[0])).name + ": " + r.stderr[-3500:])
    return r

def fixture(n, fields, depth, dup):
    unique = n - dup
    items = []
    for i in range(unique):
        extra = {}
        for j in range(fields):
            val = {"valor": f"synthetic-{i}-{j}", "activo": True, "numero": j + 0.25}
            for d in range(depth - 1):
                val = {"nivel": d, "contenido": [val, {"codigo": f"x{j}", "valor": None}]}
            extra[f"campo_{j}"] = val
        items.append({"id_articulo": f"TEST{i:06d}", "id_artd": f"D{i:06d}",
                      "modelo": f"MODELO {i:06d}", "color": ("AZUL","NEGRO","ROJO")[i % 3],
                      "talla": "", "precio": 100, "precio_desc": 75, "opc_promo": "N",
                      "opc_unico": "N", "inventario": 42, **extra})
    return items + [dict(items[i % unique]) for i in range(dup)]

scenarios = [
    ("1815_wide",1815,12,1,70),
    ("1815_deep",1815,4,3,70),
    ("4250_wide",4250,12,1,167),
    ("4250_stress",4250,36,3,167),
]
report = {"scenarios": [], "conditions": {"http": "real loopback PostgREST, service_role",
          "statement_timeout_ms": 15000, "batch_variants": 200,
          "data": "synthetic; stress is not the production payload"}}

with tempfile.TemporaryDirectory(prefix="pe-profile17-", dir="/tmp") as td:
    root = Path(td)
    data, sock = root/"data", root/"socket"
    sock.mkdir(mode=0o700)
    env = {"HOME": td, "PATH": str(pg)+":/usr/bin:/bin", "LANG":"C", "LC_ALL":"C",
           "PGCONNECT_TIMEOUT":"5"}
    psql = [pg/"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-h",sock,"-p","5432",
            "-U","postgres","-d","postgres"]
    def sql(s, single=False, allow_error=False):
        return run(psql + (["-1"] if single else []),env,s,allow_error)
    def val(s):
        return sql(s).stdout.strip()
    def query(s):
        return json.loads(val(s))
    def install(path):
        sql(path.read_text(), single=True)
    def begin(key):
        val("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true,status='idle' "
            "WHERE provider_code='forpromotional';")
        c = query("SELECT public.pe_forpromotional_cycle_begin_v1("+lit(key)+",'local-profile');")
        candidate, run_id = c["candidate_id"], c["run_id"]
        claim = query("SELECT public.pe_forpromotional_claim_source_v1("+lit(candidate)+"::uuid);")["claim_id"]
        return candidate, run_id, claim
    def pause(candidate, run_id):
        val("UPDATE public.forpromotional_atomic_candidates SET status='failed' WHERE id="+lit(candidate)+"::uuid;"
            "SELECT public.pe_forpromotional_cycle_finish_v1("+lit(run_id)+"::uuid,'failed','{}','local profile');"
            "UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false,status='disabled' "
            "WHERE provider_code='forpromotional';")
    def http(port, route, body):
        t = time.perf_counter()
        req = Request(f"http://127.0.0.1:{port}/rpc/{route}", data=body,
                      headers={"Content-Type":"application/json","Accept":"application/json"}, method="POST")
        try:
            with http_open(req,timeout=150) as response:
                status, raw = response.status,response.read()
        except HTTPError as error:
            status, raw = error.code,error.read()
        return {"wall_ms":round((time.perf_counter()-t)*1000,3),
                "status":status,"body":json.loads(raw)}
    def free_port():
        with socket.socket() as s:
            s.bind(("127.0.0.1",0))
            return s.getsockname()[1]
    proc = None
    port = free_port()
    cfg = root/"postgrest.conf"
    uri = "postgresql://pe_authenticator@/postgres?"+urlencode({"host":str(sock),"port":5432})
    cfg.write_text("db-uri = "+json.dumps(uri)+"\ndb-schemas = \"public\"\n"
                   "db-anon-role = \"service_role\"\ndb-pool = 2\n"
                   "server-host = \"127.0.0.1\"\nserver-port = "+str(port)+"\nlog-level = \"warn\"\n")
    def start_http():
        global proc
        log = open(root/"postgrest.log","a")
        proc = subprocess.Popen([postgrest,cfg],env=env,stdout=log,stderr=log)
        log.close()
        for _ in range(120):
            if proc.poll() is not None:
                raise RuntimeError("PostgREST startup: "+(root/"postgrest.log").read_text()[-2500:])
            try:
                result = http(port,"pe_profile_context",b"{}")
                if result["status"]==200:
                    return result["body"]
            except (URLError,ConnectionError,TimeoutError,OSError):
                pass
            time.sleep(0.25)
        raise RuntimeError("PostgREST did not become ready: "+(root/"postgrest.log").read_text()[-2500:])
    def stop_http():
        global proc
        if proc is not None:
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            proc = None
    started = False
    try:
        run([pg/"initdb","-D",data,"-U","postgres","--auth=trust","--no-locale","-E","UTF8"],env)
        run([pg/"pg_ctl","-D",data,"-l",root/"postgres.log","-o",
             f"-c listen_addresses='' -c unix_socket_directories={sock} -c unix_socket_permissions=0700",
             "-w","start"],env)
        started=True
        assert val("SHOW server_version_num;")=="170006" and val("SHOW listen_addresses;")==""
        report["versions"] = {"postgres":val("SHOW server_version;"),
                              "postgrest":run([postgrest,"--version"],env).stdout.strip(),
                              "node":run([node,"--version"],env).stdout.strip()}
        install(pkg/"tests/fixtures/forpromotional-cycle-recovery.sql")
        legacy=(pkg/"03_install_policy_disabled.sql").read_text()
        start=legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
        end=legacy.index("$function$;",start)+len("$function$;")
        sql(legacy[start:end],single=True)
        for name in ("10_install_atomic_staging.sql","10a_install_atomic_reconciliation.sql",
                     "16_install_forpromotional_automatic_cycle.sql"):
            install(pkg/name)
        for name in ("0011_forpromotional_certification_integrity_v3_apply.sql",
                     "0012_forpromotional_daily_source_snapshot_apply.sql",
                     "0013_forpromotional_capture_hash_once.sql"):
            install(mig/name)
        val("""CREATE TABLE public.pe_profile_payload(label text PRIMARY KEY,records jsonb,manifest jsonb,fingerprint text);
            GRANT SELECT ON public.pe_profile_payload TO service_role;
            CREATE ROLE pe_authenticator LOGIN NOINHERIT;
            GRANT service_role TO pe_authenticator;
            ALTER ROLE service_role SET statement_timeout='15000ms';
            CREATE FUNCTION public.pe_profile_context() RETURNS jsonb LANGUAGE sql AS $f$
              SELECT jsonb_build_object('role',current_user,'timeout',current_setting('statement_timeout'),
                                        'pid',pg_backend_pid()) $f$;
            GRANT EXECUTE ON FUNCTION public.pe_profile_context() TO service_role;""")
        payloads = {}
        node_script = """
          import {readFileSync} from 'node:fs';
          const m=await import(process.argv[1]);
          const result=m.reconcileForPromotionalItems(JSON.parse(readFileSync(0,'utf8')));
          if(result.invalidRecords) throw Error('invalid synthetic records');
          const s=await m.buildForPromotionalSnapshot(result);
          process.stdout.write(JSON.stringify({records:result.variants.flatMap(v=>v.sourceItems),
                                              manifest:s.variants,fingerprint:s.fingerprint}));
        """
        for label,n,fields,depth,dup in scenarios:
            raw=fixture(n,fields,depth,dup)
            result=run([node,"--experimental-strip-types","--input-type=module","-e",node_script,
                 (pkg/"functions/_shared/forpromotional-reconciliation.ts").as_uri()],env,json.dumps(raw))
            payload=json.loads(result.stdout)
            assert len(payload["records"])==n and len(payload["manifest"])==n-dup
            payloads[label]=payload
            val("INSERT INTO public.pe_profile_payload VALUES ("+lit(label)+","+
                jsql(payload["records"])+","+jsql(payload["manifest"])+","+lit(payload["fingerprint"])+");")
        candidate,run_id,claim=begin("preflight-active")
        denied=sql(migration.read_text(),single=True,allow_error=True)
        assert denied.returncode and "pause automatic cycle" in denied.stderr,denied.stderr
        assert val("SELECT to_regclass('public.forpromotional_atomic_capture_v2_sessions') IS NULL;")=="t"
        pause(candidate,run_id)
        signature="public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)"
        original_definition=val("SELECT pg_get_functiondef("+lit(signature)+"::regprocedure);")
        val("ALTER FUNCTION "+signature+" SET search_path=public;")
        denied=sql(migration.read_text(),single=True,allow_error=True)
        assert denied.returncode and "0013 capture definition or permissions changed" in denied.stderr,denied.stderr
        assert val("SELECT to_regclass('public.forpromotional_atomic_capture_v2_sessions') IS NULL;")=="t"
        sql(original_definition+";",single=True)
        dependency="public.pe_forpromotional_variant_hash_v3(text,jsonb)"
        dependency_definition=val("SELECT pg_get_functiondef("+lit(dependency)+"::regprocedure);")
        val("ALTER FUNCTION "+dependency+" SET search_path=public;")
        denied=sql(migration.read_text(),single=True,allow_error=True)
        assert denied.returncode and "V3 dependency definition or permissions changed" in denied.stderr,denied.stderr
        assert val("SELECT to_regclass('public.forpromotional_atomic_capture_v2_sessions') IS NULL;")=="t"
        sql(dependency_definition+";",single=True)
        install(migration)
        report["preflight"]={"active_blocked":True,"drift_blocked":True,"v3_drift_blocked":True}
        report["postgrest_context"]=start_http()
        assert report["postgrest_context"]["timeout"]=="15s"
        def rpc(name,params):
            return http(port,name,json.dumps(params,ensure_ascii=False,separators=(",",":")).encode())
        def ok(name,params,idem=None):
            r=rpc(name,params)
            assert r["status"]==200 and r["body"].get("ok") is True,(name,r)
            if idem is not None: assert r["body"]["idempotent"] is idem,(name,r)
            return r["wall_ms"]
        def fail(name,params,message):
            r=rpc(name,params)
            assert r["status"]>=400 and message in r["body"].get("message",""),(name,r)
            return r
        def common(candidate,claim,payload):
            return {"p_candidate_id":candidate,"p_claim_id":claim,"p_fingerprint":payload["fingerprint"]}
        def chunks(payload):
            pos=0
            for offset in range(0,len(payload["manifest"]),200):
                count=sum(m["api_occurrences"] for m in payload["manifest"][offset:offset+200])
                yield offset,payload["records"][pos:pos+count]
                pos+=count
            assert pos==len(payload["records"])
        legacy_candidate,legacy_run,legacy_claim=begin("legacy-parity")
        legacy=rpc("pe_forpromotional_capture_source_v1",{
            **common(legacy_candidate,legacy_claim,payloads["1815_wide"]),
            "p_records":payloads["1815_wide"]["records"],"p_manifest":payloads["1815_wide"]["manifest"]})
        assert legacy["status"]==200 and legacy["body"]["idempotent"] is False,legacy
        legacy_hash=val("SELECT capture_payload_hash FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id="+lit(legacy_candidate)+"::uuid;")
        pause(legacy_candidate,legacy_run)
        for label,n,fields,depth,dup in scenarios:
            payload=payloads[label]
            candidate,run_id,claim=begin("batch-"+label)
            base=common(candidate,claim,payload)
            begin_args={**base,"p_record_count":n,"p_manifest":payload["manifest"]}
            t=time.perf_counter()
            ms=[ok("pe_forpromotional_capture_begin_v2",begin_args,False),
                ok("pe_forpromotional_capture_begin_v2",begin_args,True)]
            fail("pe_forpromotional_capture_finalize_v2",base,"capture batches incomplete")
            parts=list(chunks(payload))
            first={"p_candidate_id":candidate,"p_claim_id":claim,"p_fingerprint":payload["fingerprint"],
                   "p_offset":parts[0][0],"p_records":parts[0][1]}
            damaged=json.loads(json.dumps(first))
            damaged["p_records"][0]["precio_desc"]=1
            fail("pe_forpromotional_capture_batch_v2",damaged,"capture batch does not match V3 manifest")
            assert val("SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id="+lit(candidate)+"::uuid;")=="0"
            reordered=json.loads(json.dumps(first))
            rows=reordered["p_records"]
            other=next(i for i,r in enumerate(rows) if r["id_articulo"]!=rows[0]["id_articulo"])
            rows[0],rows[other]=rows[other],rows[0]
            fail("pe_forpromotional_capture_batch_v2",reordered,"capture batch order mismatch")
            assert val("SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id="+lit(candidate)+"::uuid;")=="0"
            fail("pe_forpromotional_capture_batch_v2",{**first,"p_fingerprint":"0"*64},"capture session mismatch")
            if label=="1815_wide":
                holder=subprocess.Popen(list(map(str,psql)),stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,text=True,env=env,bufsize=1)
                try:
                    holder.stdin.write("BEGIN; SELECT id FROM public.forpromotional_atomic_candidates WHERE id="+
                                       lit(candidate)+"::uuid FOR UPDATE;\nSELECT 'PE_LOCK_READY';\n")
                    holder.stdin.flush()
                    while True:
                        line=holder.stdout.readline()
                        if not line: raise RuntimeError("lock holder failed: "+holder.stderr.read())
                        if line.strip()=="PE_LOCK_READY": break
                    statement=("BEGIN; SET LOCAL statement_timeout='500ms'; SET LOCAL ROLE service_role; "
                        "SELECT public.pe_forpromotional_capture_batch_v2("+lit(candidate)+"::uuid,"+
                        lit(claim)+"::uuid,"+lit(payload["fingerprint"])+",0,"+jsql(first["p_records"])+");")
                    timed=sql(statement,allow_error=True)
                    assert timed.returncode and "canceling statement due to statement timeout" in timed.stderr,timed.stderr
                finally:
                    holder.stdin.write("ROLLBACK;\n\\q\n")
                    holder.stdin.flush()
                    holder.wait(timeout=10)
                assert val("SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id="+lit(candidate)+"::uuid;")=="0"
                report["batch_lock_timeout_atomic"]=True
            with ThreadPoolExecutor(max_workers=2) as pool:
                concurrent=list(pool.map(lambda _:rpc("pe_forpromotional_capture_batch_v2",first),range(2)))
            assert all(r["status"]==200 for r in concurrent),concurrent
            assert sorted(r["body"]["idempotent"] for r in concurrent)==[False,True],concurrent
            ms.extend(r["wall_ms"] for r in concurrent)
            for offset,records in parts[1:]:
                ms.append(ok("pe_forpromotional_capture_batch_v2",
                             {**base,"p_offset":offset,"p_records":records},False))
            ms.append(ok("pe_forpromotional_capture_finalize_v2",base,False))
            ms.append(ok("pe_forpromotional_capture_finalize_v2",base,True))
            ms.append(ok("pe_forpromotional_capture_batch_v2",first,True))
            fail("pe_forpromotional_capture_batch_v2",damaged,"capture batch differs from existing batch")
            elapsed=round((time.perf_counter()-t)*1000,3)
            counts=query("SELECT jsonb_build_object('variants',count(*),'records',sum(jsonb_array_length(source_items))) "
                         "FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id="+lit(candidate)+"::uuid;")
            assert counts=={"variants":n-dup,"records":n},counts
            assert val("SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id="+lit(candidate)+"::uuid;")=="0"
            page=rpc("pe_forpromotional_read_source_v1",{"p_candidate_id":candidate,"p_offset":0,"p_limit":200})
            assert page["status"]==200 and page["body"]["source_fingerprint"]==payload["fingerprint"],page
            if label=="1815_wide":
                current_hash=val("SELECT capture_payload_hash FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id="+lit(candidate)+"::uuid;")
                assert current_hash==legacy_hash,(current_hash,legacy_hash)
                mismatches=val("SELECT count(*) FROM (SELECT ordinal,variant_key,source_items FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id="+lit(candidate)+"::uuid) a "
                    "FULL JOIN (SELECT ordinal,variant_key,source_items FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id="+lit(legacy_candidate)+"::uuid) b USING (ordinal) "
                    "WHERE a.variant_key IS DISTINCT FROM b.variant_key OR a.source_items IS DISTINCT FROM b.source_items;")
                assert mismatches=="0",mismatches
                retry=rpc("pe_forpromotional_capture_source_v1",{**base,"p_records":payload["records"],"p_manifest":payload["manifest"]})
                assert retry["status"]==200 and retry["body"]["idempotent"] is True,retry
            row={"label":label,"records":n,"unique":n-dup,"batches":len(parts),"max_rpc_ms":max(ms),
                 "all_rpc_ms":round(sum(ms),3),"test_wall_ms":elapsed,"counts":counts}
            report["scenarios"].append(row)
            print("BATCH",json.dumps(row),flush=True)
            pause(candidate,run_id)
        # Exercise the actual TypeScript batch client against the local HTTP API.
        candidate,run_id,claim=begin("typescript-client")
        payload=payloads["1815_wide"]
        js="""
          import {readFileSync} from 'node:fs';
          const m=await import(process.argv[1]);
          const x=JSON.parse(readFileSync(0,'utf8'));
          const calls={};
          const invoke=async (name,params)=>{
            calls[name]=(calls[name]??0)+1;
            const r=await fetch('http://127.0.0.1:'+process.argv[2]+'/rpc/'+name,{
              method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(params)});
            const body=await r.json();
            if(!r.ok) throw Error(name+': '+body.message);
            return body;
          };
          await m.captureForPromotionalInBatches(x.payload,x.candidate,x.claim,invoke);
          await m.captureForPromotionalInBatches(x.payload,x.candidate,x.claim,invoke);
          process.stdout.write(JSON.stringify(calls));
        """
        module=pkg/"functions/_shared/forpromotional-source-batches.ts"
        result=run([node,"--experimental-strip-types","--input-type=module","-e",js,module.as_uri(),str(port)],
                   env,json.dumps({"payload":payload,"candidate":candidate,"claim":claim}))
        calls=json.loads(result.stdout)
        assert calls=={"pe_forpromotional_capture_begin_v2":2,
                       "pe_forpromotional_capture_batch_v2":9,
                       "pe_forpromotional_capture_finalize_v2":1},calls
        assert val("SELECT capture_payload_hash FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id="+
                   lit(candidate)+"::uuid;")==legacy_hash
        report["typescript_client"]={"calls":calls,"legacy_hash_matches":True}
        pause(candidate,run_id)
        # Leave an interrupted capture to verify the rollback archives its evidence.
        candidate,run_id,claim=begin("rollback-guard")
        payload=payloads["1815_wide"]
        base=common(candidate,claim,payload)
        ok("pe_forpromotional_capture_begin_v2",{**base,"p_record_count":1815,"p_manifest":payload["manifest"]},False)
        offset,records=next(chunks(payload))
        ok("pe_forpromotional_capture_batch_v2",{**base,"p_offset":offset,"p_records":records},False)
        rejected=sql(rollback.read_text(),single=True,allow_error=True)
        assert rejected.returncode and "pause automatic cycle" in rejected.stderr,rejected.stderr
        pause(candidate,run_id)
        assert val("SELECT has_function_privilege('authenticated','public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)','EXECUTE');")=="f"
        assert val("SELECT has_function_privilege('service_role','public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)','EXECUTE');")=="t"
        assert val("SELECT has_table_privilege('service_role','public.forpromotional_atomic_capture_v2_rows','SELECT');")=="f"
        val("ALTER FUNCTION public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text) SET search_path=public;")
        rejected=sql(rollback.read_text(),single=True,allow_error=True)
        assert rejected.returncode and "definition or permissions changed" in rejected.stderr,rejected.stderr
        assert val("SELECT to_regprocedure('public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)') IS NOT NULL;")=="t"
        val("ALTER FUNCTION public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text) SET search_path=pg_catalog,public,pg_temp;")
        before=val("SELECT count(*) FROM public.forpromotional_atomic_source_snapshots;")
        stop_http()
        install(rollback)
        assert val("SELECT to_regprocedure('public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)') IS NULL;")=="t"
        assert val("SELECT count(*) FROM pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_rows WHERE candidate_id="+lit(candidate)+"::uuid;")=="200"
        assert val("SELECT count(*) FROM public.forpromotional_atomic_source_snapshots;")==before
        assert val("SELECT count(*) FROM pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_sessions;")=="6"
        report["rollback"]={"active_blocked":True,"drift_blocked_atomically":True,"archived_partial_rows":200,
                            "original_snapshots_preserved":int(before),"sessions_archived":6}
        print("PASS permisos, reintentos, paridad, interrupción y reversión con archivo",flush=True)
    finally:
        stop_http()
        if started or (data/"postmaster.pid").exists():
            run([pg/"pg_ctl","-D",data,"-m","immediate","-w","stop"],env)
if args.out:
    args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
