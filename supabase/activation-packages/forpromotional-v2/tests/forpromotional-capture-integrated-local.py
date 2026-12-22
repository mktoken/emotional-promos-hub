#!/usr/bin/env python3
"""Run real ForPromotional handlers under local Deno, PostgreSQL and PostgREST."""
import argparse, concurrent.futures, http.server, json, os, shutil, socket
import subprocess, tempfile, threading, time
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse, parse_qs

p=argparse.ArgumentParser()
p.add_argument("--repo",type=Path,required=True)
p.add_argument("--pg-bin",type=Path,required=True)
p.add_argument("--postgrest",type=Path,required=True)
p.add_argument("--deno",default=shutil.which("deno"))
p.add_argument("--deno-dir",type=Path,required=True)
p.add_argument("--fixtures",type=Path,default=Path(__file__).resolve().parent/"fixtures/forpromotional-capture-integrated")
p.add_argument("--sizes",default="1000,4301")
p.add_argument("--out",type=Path,required=True)
a=p.parse_args()
repo=a.repo.resolve(); pg=a.pg_bin.resolve(); pkg=repo/"supabase/activation-packages/forpromotional-v2"
fixtures=a.fixtures.resolve(); deno=str(a.deno)
opener=build_opener(ProxyHandler({}))
def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1",0)); return s.getsockname()[1]
def request(url,method="GET",timeout=1800):
    try:
        with opener.open(Request(url,method=method),timeout=timeout) as r:
            return r.status,r.read()
    except HTTPError as e: return e.code,e.read()
def literal(s): return "'"+str(s).replace("'","''")+"'"
def command(args,env,sql=None,fail=False):
    p=subprocess.run(list(map(str,args)),input=sql,text=True,capture_output=True,env=env,timeout=1800)
    if fail:
        if p.returncode==0: raise AssertionError("Expected failure")
    elif p.returncode:
        raise RuntimeError(Path(str(args[0])).name+": "+p.stderr[-4000:])
    return p.stdout.strip(),p.stderr

def cpu_rss(pid):
    p=subprocess.run(["/bin/ps","-o","time=,rss=","-p",str(pid)],capture_output=True,text=True)
    if p.returncode: return None
    try:
        clock,rss=p.stdout.strip().split()
        days=0
        if "-" in clock: d,clock=clock.split("-");days=int(d)
        parts=[float(x) for x in clock.split(":")]
        secs=sum(x*60**i for i,x in enumerate(reversed(parts)))+days*86400
        return secs,int(rss)*1024
    except (ValueError,TypeError): return None

class Monitor:
    def __init__(self,workers):
        self.workers=workers;self.start={};self.end={};self.peak={};self.stop=threading.Event()
    def sample(self):
        for name,p in self.workers.items():
            x=cpu_rss(p.pid)
            if x:
                self.start.setdefault(name,x[0]); self.end[name]=x[0]
                self.peak[name]=max(self.peak.get(name,0),x[1])
    def loop(self):
        while not self.stop.wait(.5): self.sample()
    def __enter__(self):
        self.sample(); self.thread=threading.Thread(target=self.loop,daemon=True);self.thread.start();return self
    def __exit__(self,*_):
        self.stop.set();self.thread.join();self.sample()
    def report(self):
        return {name:{"cpu_seconds":round(self.end[name]-self.start[name],2),
                      "peak_rss_mib":round(self.peak[name]/1048576,1)} for name in self.start}

report={"runtime":"Deno local, real Edge handlers; not Supabase Edge Runtime",
        "conditions":{"network":"loopback only during test; synthetic provider and credentials",
                      "cpu_memory":"ps process CPU delta and 0.5 s sampled RSS, includes worker overhead",
                      "retry_clock":"test-only +16 min worker clock and run started_at fixture adjustment",
                      "statement_timeout":"not a production setting",
                      "invocation_cpu":"Deno process CPU delta around each sync handler; user+system, includes process background; sequential requests",
                      "supabase_limits":"not measured; local Deno is not Supabase Edge Runtime"},"runs":[],"abandoned":[]}
with tempfile.TemporaryDirectory(prefix="pe-integrated-",dir="/tmp") as td:
    root=Path(td); data=root/"data"; sock=root/"socket";sock.mkdir(mode=0o700)
    env={"HOME":td,"PATH":str(pg)+":/usr/local/bin:/usr/bin:/bin","LANG":"C","LC_ALL":"C",
         "PGCONNECT_TIMEOUT":"5"}
    db="postgres"
    def sql(s,dbn=None,fail=False,variables=None,single=False):
        args=[pg/"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-h",sock,"-p","5432","-U","postgres","-d",dbn or db]
        for k,v in (variables or {}).items(): args+=["-v",f"{k}={v}"]
        if single: args+=["-1"]
        return command(args,env,s,fail)
    def val(s,**kw): return sql(s,**kw)[0]
    def obj(s): return json.loads(val(s))
    def install(path): sql(path.read_text(),single=True)
    children=[]
    def stop(proc):
        if proc and proc.poll() is None:
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired: proc.kill();proc.wait()
    def child(cmd,penv,log):
        f=open(log,"a");pr=subprocess.Popen(list(map(str,cmd)),env=penv,stdout=f,stderr=f);f.close()
        children.append(pr);return pr
    def ready(proc,url,log,method="GET"):
        for _ in range(200):
            if proc.poll() is not None: raise RuntimeError("worker exited: "+log.read_text()[-3500:])
            try:
                status,_=request(url,method,2)
                if status in (200,204): return
            except (OSError,URLError,TimeoutError): pass
            time.sleep(.15)
        raise RuntimeError("worker not ready: "+log.read_text()[-3500:])
    provider={"count":0,"body":b""}; mutex=threading.Lock()
    barrier_event=threading.Event(); barrier_seen=[]
    class Provider(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            parsed=urlparse(self.path)
            if parsed.path=="/barrier":
                barrier_seen.append(parse_qs(parsed.query).get("stage",[""])[0])
                self.send_response(204);self.end_headers();barrier_event.set();return
            if self.path!="/provider": self.send_error(404);return
            with mutex:
                provider["count"]+=1;body=provider["body"]
            self.send_response(200);self.send_header("content-type","application/json")
            self.send_header("content-length",str(len(body)));self.end_headers();self.wfile.write(body)
        def log_message(self,*_): pass
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Provider)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}"
    pg_started=False
    try:
        command([pg/"initdb","-D",data,"-U","postgres","--auth=trust","--no-locale","-E","UTF8"],env)
        command([pg/"pg_ctl","-D",data,"-l",root/"postgres.log","-o",
                 f"-c listen_addresses='' -c unix_socket_directories={sock} -c unix_socket_permissions=0700",
                 "-w","start"],env)
        pg_started=True
        assert val("SHOW server_version_num;")=="170006"
        assert val("SHOW listen_addresses;")==""
        report["versions"]={"postgres":val("SHOW server_version;"),
            "postgrest":command([a.postgrest.resolve(),"--version"],env)[0],
            "deno":command([deno,"--version"],env)[0].splitlines()[0]}
        def setup(dbname,n):
            command([pg/"createdb","-h",sock,"-p","5432","-U","postgres",dbname],env)
            fixture=(pkg/"tests/fixtures/forpromotional-cycle-recovery.sql").read_text()
            for role in ("anon","authenticated","service_role"):
                if val("SELECT count(*) FROM pg_roles WHERE rolname="+literal(role)+";",dbn="postgres")=="1":
                    fixture=fixture.replace("CREATE ROLE "+role+" NOLOGIN"+(" BYPASSRLS" if role=="service_role" else "")+";","")
            sql(fixture,dbn=dbname,single=True)
            legacy=(pkg/"03_install_policy_disabled.sql").read_text()
            start=legacy.index("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(")
            end=legacy.index("$function$;",start)+len("$function$;")
            sql(legacy[start:end],dbn=dbname,single=True)
            for name in ("10_install_atomic_staging.sql","10a_install_atomic_reconciliation.sql",
                         "16_install_forpromotional_automatic_cycle.sql"):
                sql((pkg/name).read_text(),dbn=dbname,single=True)
            for name in ("0011_forpromotional_certification_integrity_v3_apply.sql",
                         "0012_forpromotional_daily_source_snapshot_apply.sql",
                         "0013_forpromotional_capture_hash_once.sql"):
                sql((repo/"drizzle/migrations"/name).read_text(),dbn=dbname,single=True)
            sql((repo/"drizzle/migrations/0014_forpromotional_capture_batches.sql").read_text(),dbn=dbname,single=True)
            sql("GRANT SELECT ON public.proveedores, public.provider_raw_products, public.producto_proveedor_ofertas,"
                "public.producto_precio_escalas,public.producto_proveedor_stock,public.producto_b2b_oferta_map,"
                "public.catalog_price_cache_v2_shadow,public.forpromotional_atomic_cycle_state TO service_role;"
                "GRANT SELECT,INSERT,UPDATE ON public.forpromotional_atomic_candidates,"
                "public.forpromotional_atomic_variant_shadow,public.forpromotional_atomic_cost_shadow,"
                "public.forpromotional_atomic_exceptions TO service_role;"
                "CREATE ROLE pe_authenticator LOGIN NOINHERIT; GRANT service_role TO pe_authenticator;"
                "UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true,status='idle' "
                "WHERE provider_code='forpromotional';",dbn=dbname)
            sql((fixtures/"seed.sql").read_text(),dbn=dbname,variables={"n":n},single=True)
        cases=[(f"load_{n}",n,None) for n in [int(x) for x in a.sizes.split(",")]]
        cases += [("crash_before",250,"before_batch"),("crash_after",250,"after_activate")]
        for label,n,crash in cases:
            db=f"pe_case_{label}"
            barrier_event.clear();barrier_seen.clear()
            setup(db,n)
            # Roles are cluster-wide. Drop the test authenticator when changing databases.
            records=[{"id_articulo":f"TEST{i:06d}","id_artd":f"D{i:06d}","modelo":f"MODELO {i:06d}",
                      "color":"AZUL","talla":"","precio":100,"precio_desc":75,"opc_promo":"N",
                      "opc_unico":"N","inventario":42,
                      **{f"campo_{j}":{"valor":f"sintetico-{i}-{j}","activo":True,"numero":j+.25}
                         for j in range(12)}} for i in range(1,n+1)]
            dup=167 if n==4301 else 0
            records.extend(dict(x) for x in records[:dup])
            provider["body"]=json.dumps({"products":records},separators=(",",":")).encode()
            provider["count"]=0
            pgport,sp,cp=free_port(),free_port(),free_port()
            pgurl=f"http://127.0.0.1:{pgport}";syncurl=f"http://127.0.0.1:{sp}";cycleurl=f"http://127.0.0.1:{cp}"
            cfg=root/f"{db}.conf"
            uri=f"postgresql://pe_authenticator@/{db}?"+urlencode({"host":str(sock),"port":5432})
            cfg.write_text("db-uri = "+json.dumps(uri)+"\ndb-schemas = \"public\"\ndb-anon-role = \"service_role\"\n"
                "db-pool = 10\nserver-host = \"127.0.0.1\"\nserver-port = "+str(pgport)+"\nlog-level = \"error\"\n")
            pgrlog=root/f"{db}-postgrest.log"
            pgr=child([a.postgrest.resolve(),cfg],env,pgrlog)
            ready(pgr,pgurl+"/proveedores?select=id&limit=1",pgrlog)
            def edge(which,port,fail="",shift=0,stop_at=""):
                handler=repo/"supabase/functions"/which/"index.ts"
                penv={**env,"DENO_DIR":str(a.deno_dir.resolve()),"SUPABASE_URL":base,
                      "SUPABASE_SERVICE_ROLE_KEY":"local-test","SUPABASE_ANON_KEY":"local-test",
                      "FORPROMOTIONAL_API_TOKEN":"local-test","PROVIDERS_TEST_KEY":"local-test",
                      "STOCK_REFRESH_CRON_KEY":"local-test","PE_POSTGREST_URL":pgurl,
                      "PE_SYNC_URL":syncurl,"PE_HANDLER_URL":handler.as_uri(),"PE_PORT":str(port),
                      "PE_FAIL_BATCH_OFFSET":str(fail),"PE_CLOCK_SHIFT_MS":str(shift),
                      "PE_STOP_AT":stop_at,"PE_HANDLER_KIND":"sync" if which.startswith("sync") else "cycle"}
                log=root/f"{db}-{which}.log"
                log.write_text("")
                proc=child([deno,"run","--no-config","--no-lock","--cached-only",
                           "--allow-net=127.0.0.1","--allow-env","--allow-read="+str(repo),
                           fixtures/"edge-local.ts"],penv,log)
                ready(proc,(syncurl if which.startswith("sync") else cycleurl)+"/",log,"OPTIONS")
                return proc,log
            def cycle():
                t=time.perf_counter()
                req=Request(cycleurl+"/?page_size=200",method="POST",headers={"x-stock-refresh-key":"local-test"})
                try:
                    with opener.open(req,timeout=1800) as r: status,body=r.status,r.read()
                except HTTPError as e: status,body=e.code,e.read()
                return status,json.loads(body),round(time.perf_counter()-t,3)
            sync,slog=edge("sync-forpromotional-products-v2",sp,fail=200 if n==1000 else "",
                           stop_at=crash if crash=="before_batch" else "")
            runner,clog=edge("run-forpromotional-atomic-cycle-v1",cp,
                             stop_at=crash if crash=="after_activate" else "")
            if crash:
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    pending=pool.submit(cycle)
                    deadline=time.monotonic()+90
                    while not barrier_event.wait(.1):
                        if pending.done() or time.monotonic()>deadline:
                            runner.kill();sync.kill()
                            raise AssertionError((crash,clog.read_text()[-2500:],slog.read_text()[-2500:]))
                    assert barrier_seen==[crash],barrier_seen
                    # Kill both actual local handlers. No live worker may resume after attestation.
                    runner.kill();runner.wait(timeout=10);sync.kill();sync.wait(timeout=10)
                    try: pending.result(timeout=15)
                    except (OSError,URLError,TimeoutError,ConnectionError): pass
                    else: raise AssertionError("orchestrator unexpectedly returned")
                observed=obj("SELECT jsonb_build_object('run',r.id,'candidate',c.id,'run_status',r.status,"
                    "'candidate_status',c.status,'generation_status',g.status,'current_is_base',"
                    "(SELECT generation_id=c.base_generation_id FROM public.catalog_price_v2_releases WHERE is_current),"
                    "'current_is_candidate',(SELECT generation_id=g.id FROM public.catalog_price_v2_releases WHERE is_current),"
                    "'partial',(SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=c.id)) "
                    "FROM public.forpromotional_atomic_cycle_runs r JOIN public.forpromotional_atomic_candidates c ON c.id=r.candidate_id "
                    "JOIN public.catalog_price_cache_v2_generations g ON g.id=c.catalog_generation_id WHERE r.status='running';")
                rid=observed["run"];cid=observed["candidate"]
                action="abort_before_activation" if crash=="before_batch" else "confirm_after_activation"
                def recover(action=action,attest=True,incident="LOCAL-CRASH-001",fail=None,candidate=cid,role=False):
                    q=("SELECT public.pe_forpromotional_recover_cycle_v2("+literal(rid)+"::uuid,"+
                       literal(candidate)+"::uuid,"+literal(action)+","+("true" if attest else "false")+","+
                       literal(incident)+");")
                    if role: q="SET ROLE service_role; "+q
                    if fail:
                        _,err=sql(q,fail=True)
                        assert fail in err,err
                        return None
                    return json.loads(val(q))
                if crash=="before_batch":
                    assert observed["candidate_status"]=="building" and observed["generation_status"]=="running" \
                        and observed["current_is_base"] and observed["partial"]==200,observed
                else:
                    assert observed["candidate_status"]=="active" and observed["generation_status"]=="certified" \
                        and observed["current_is_candidate"],observed
                assert observed["run_status"]=="running" and provider["count"]==1,observed
                recover(fail="automatic cycle must be paused")
                val("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=false,status='disabled';")
                recover(attest=False,fail="explicit worker stop")
                recover(incident="x",fail="explicit worker stop")
                recover(candidate="00000000-0000-0000-0000-000000000000",fail="query returned no rows")
                recover(role=True,fail="permission denied for function")
                original_result=val("SELECT result::text FROM public.forpromotional_atomic_cycle_runs WHERE id="+literal(rid)+"::uuid;")
                val("UPDATE public.forpromotional_atomic_cycle_runs SET result='[]'::jsonb WHERE id="+literal(rid)+"::uuid;")
                recover(fail="cycle result must be an object")
                val("UPDATE public.forpromotional_atomic_cycle_runs SET result="+literal(original_result)+"::jsonb WHERE id="+literal(rid)+"::uuid;")
                val("INSERT INTO cron.job VALUES ('catalog-stock-refresh-forpromotional',true,'local');")
                recover(fail="cron must be paused")
                val("DELETE FROM cron.job WHERE jobname='catalog-stock-refresh-forpromotional';")
                if crash=="after_activate":
                    recover(action="abort_before_activation",fail="candidate cannot be safely aborted")
                    val("UPDATE public.producto_proveedor_stock SET cantidad=999 WHERE id=md5('stock')::uuid;")
                    recover(fail="activation evidence or live values differ")
                    val("UPDATE public.producto_proveedor_stock SET cantidad=42 WHERE id=md5('stock')::uuid;")
                receipt=recover()
                assert receipt["status"]==("failed" if crash=="before_batch" else "succeeded") and not receipt["idempotent"],receipt
                assert recover()["idempotent"] is True
                final=obj("SELECT jsonb_build_object('run',r.status,'candidate',c.status,'generation',g.status,"
                    "'current_is_base',(SELECT generation_id=c.base_generation_id FROM public.catalog_price_v2_releases WHERE is_current),"
                    "'current_is_candidate',(SELECT generation_id=g.id FROM public.catalog_price_v2_releases WHERE is_current),"
                    "'partial',(SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=c.id)) "
                    "FROM public.forpromotional_atomic_cycle_runs r JOIN public.forpromotional_atomic_candidates c ON c.id=r.candidate_id "
                    "JOIN public.catalog_price_cache_v2_generations g ON g.id=c.catalog_generation_id WHERE r.id="+literal(rid)+"::uuid;")
                if crash=="before_batch":
                    assert final=={"run":"failed","candidate":"failed","generation":"failed","current_is_base":True,
                                   "current_is_candidate":False,"partial":200},final
                    val("UPDATE public.forpromotional_atomic_cycle_runs SET started_at=now()-interval '16 minutes' WHERE id="+literal(rid)+"::uuid;")
                else:
                    assert final["run"]=="succeeded" and final["candidate"]=="active" and final["current_is_candidate"],final
                val("UPDATE public.forpromotional_atomic_cycle_state SET automatic_enabled=true,status='idle';")
                sync,slog=edge("sync-forpromotional-products-v2",sp)
                runner,clog=edge("run-forpromotional-atomic-cycle-v1",cp,shift=960000 if crash=="before_batch" else 0)
                status,retry,seconds=cycle()
                if crash=="before_batch":
                    assert status==200 and retry.get("status")=="succeeded" and retry["candidate_id"]!=cid,retry
                    assert provider["count"]==2
                    assert val("SELECT count(*) FROM public.forpromotional_atomic_candidates;")=="2"
                else:
                    assert status==200 and retry.get("reason")=="daily_cycle_already_completed",retry
                    assert provider["count"]==1
                report["abandoned"].append({"kill_point":crash,"before":observed,"after":final,
                    "recovery_status":receipt["status"],"idempotent":True,"retry_seconds":seconds,
                    "retry":retry.get("status") or retry.get("reason"),"provider_calls":provider["count"],
                    "guards":["paused","attestation","incident","identity","owner_only","result_shape","cron"]+
                             (["active_abort_blocked","live_drift_blocked"] if crash=="after_activate" else [])})
                stop(sync);stop(runner);stop(pgr);val("DROP ROLE pe_authenticator;")
                print("ABANDONED",json.dumps(report["abandoned"][-1]),flush=True)
                continue
            if n==1000:
                status,body,elapsed=cycle()
                assert status==500 and body["run_closure"]=="failed" and not body["requires_reconciliation"],(status,body)
                failed=body["candidate_id"]; run=body["run_id"]
                state=obj("SELECT jsonb_build_object('candidate',c.status,'run',r.status,'generation',g.status,"
                    "'staged',(SELECT count(*) FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=c.id),"
                    "'snapshot',(SELECT count(*) FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id=c.id)) "
                    "FROM public.forpromotional_atomic_candidates c JOIN public.forpromotional_atomic_cycle_runs r "
                    "ON r.candidate_id=c.id JOIN public.catalog_price_cache_v2_generations g ON g.id=c.catalog_generation_id "
                    "WHERE c.id="+literal(failed)+"::uuid;")
                assert state["candidate"]=="failed" and state["run"]=="failed" and state["staged"]==200 and state["snapshot"]==0 and state["generation"]=="failed",state
                assert provider["count"]==1
                status,blocked,_=cycle()
                assert status==200 and blocked.get("reason")=="retry_backoff",blocked
                assert provider["count"]==1
                report["interruption"]={"seconds":elapsed,"state":state,"immediate_retry":blocked["reason"],
                                        "provider_calls":provider["count"]}
                stop(sync);stop(runner)
                val("UPDATE public.forpromotional_atomic_cycle_runs SET started_at=now()-interval '16 minutes' "
                    "WHERE id="+literal(run)+"::uuid;")
                sync,slog=edge("sync-forpromotional-products-v2",sp)
                runner,clog=edge("run-forpromotional-atomic-cycle-v1",cp,shift=960000)
            with Monitor({"sync":sync,"cycle":runner}) as monitor:
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                    future=pool.submit(cycle)
                    if n==1000:
                        for _ in range(300):
                            if val("SELECT count(*) FROM public.forpromotional_atomic_cycle_runs WHERE status='running';")=="1": break
                            if future.done(): break
                            time.sleep(.05)
                        second=pool.submit(cycle).result()
                        assert second[1].get("skipped") is True and second[1].get("reason") in (
                            "cycle_in_progress","idempotent_run_still_running"),second
                        report["concurrent_duplicate"]={"http":second[0],"reason":second[1].get("reason")}
                    status,body,elapsed=future.result()
            if status!=200 or not body.get("ok") or body.get("status")!="succeeded":
                raise AssertionError((status,body,clog.read_text()[-3000:],slog.read_text()[-3000:]))
            cid=body["candidate_id"]
            invocations=[json.loads(line.split("PE_SYNC_INVOCATION ",1)[1]) for line in slog.read_text().splitlines()
                         if "PE_SYNC_INVOCATION " in line]
            assert len(invocations)==len(body["pages"]) and all(x["status"]==200 for x in invocations),invocations
            assert [x["offset"] for x in invocations]==[p["offset"] for p in body["pages"]],invocations
            check=obj("SELECT jsonb_build_object('candidate',c.status,'run',r.status,"
                "'fingerprint',c.api_expected_source_fingerprint,'version',c.api_fingerprint_version,"
                "'variants',(SELECT count(*) FROM public.forpromotional_atomic_variant_shadow WHERE candidate_id=c.id),"
                "'costs',(SELECT count(*) FROM public.forpromotional_atomic_cost_shadow WHERE candidate_id=c.id),"
                "'snapshots',(SELECT count(*) FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id=c.id),"
                "'bad',(SELECT count(*) FROM public.forpromotional_atomic_cost_shadow s "
                "JOIN public.forpromotional_atomic_variant_shadow v ON v.candidate_id=s.candidate_id AND v.variant_key=s.variant_sku "
                "WHERE s.candidate_id=c.id AND (s.unit_cost IS DISTINCT FROM v.unit_cost OR s.stock_qty IS DISTINCT FROM v.stock_qty "
                "OR s.source_fingerprint IS DISTINCT FROM v.source_fingerprint))) "
                "FROM public.forpromotional_atomic_candidates c JOIN public.forpromotional_atomic_cycle_runs r "
                "ON r.candidate_id=c.id WHERE c.id="+literal(cid)+"::uuid;")
            assert check["candidate"]=="active" and check["run"]=="succeeded" and check["version"]==3,check
            assert check["variants"]==n and check["costs"]==n and check["snapshots"]==1 and check["bad"]==0,check
            assert len(body["pages"])==(n+199)//200 and all(x["source_fingerprint"]==check["fingerprint"] for x in body["pages"])
            assert provider["count"]==(2 if n==1000 else 1)
            assert val("SELECT count(*) FROM public.forpromotional_atomic_candidates;")==("2" if n==1000 else "1")
            assert val("SELECT count(*) FROM public.forpromotional_atomic_source_claims;")==("1" if n==1000 else "0")
            assert val("SELECT count(*) FROM public.forpromotional_atomic_source_claims WHERE candidate_id="+literal(cid)+"::uuid;")=="0"
            assert val("SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current;")=="1"
            # Retrying an already completed page must read the same snapshot without recapture.
            query=urlencode({"mode":"shadow_write","candidate_id":cid,"limit":"200","offset":"0","test_key":"local-test"})
            req=Request(syncurl+"/?"+query,headers={"x-stock-refresh-key":"local-test"})
            with opener.open(req,timeout=60) as response: replay=json.loads(response.read())
            assert replay["ok"] and replay["already_complete"] and replay["source_fingerprint"]==check["fingerprint"],replay
            assert provider["count"]==(2 if n==1000 else 1)
            # A closed, activated candidate must never be marked failed by the abort path.
            _,err=sql("SELECT public.pe_forpromotional_abort_candidate_v2("+literal(body["run_id"])+"::uuid,"+
                literal(cid)+"::uuid,'{}','local post-activation check');",fail=True)
            assert "candidate cannot be safely closed" in err,err
            assert val("SELECT status FROM public.forpromotional_atomic_candidates WHERE id="+literal(cid)+"::uuid;")=="active"
            status,again,_=cycle()
            assert status==200 and again.get("reason")=="daily_cycle_already_completed" and provider["count"]==(2 if n==1000 else 1),again
            metrics=[json.loads(line.split("PE_METRIC ",1)[1]) for line in clog.read_text().splitlines() if "PE_METRIC " in line]
            assert metrics,clog.read_text()[-2000:]
            row={"variants":n,"source_rows":n+dup,"pages":len(body["pages"]),"cycle_seconds":elapsed,
                 "certification_ms":round(metrics[-1]["ms"],3),"worker":monitor.report(),"checks":check,
                 "provider_calls":provider["count"],"daily_retry":again["reason"],
                 "replay_without_recapture":True,"active_abort_blocked":True,
                 "sync_invocations":[{k:round(v,3) if isinstance(v,float) else v for k,v in x.items()} for x in invocations],
                 "sync_max_cpu_ms":round(max(x["cpu_user_us"]+x["cpu_system_us"] for x in invocations)/1000,3),
                 "sync_total_cpu_ms":round(sum(x["cpu_user_us"]+x["cpu_system_us"] for x in invocations)/1000,3)}
            report["runs"].append(row)
            print("CYCLE",json.dumps(row),flush=True)
            stop(sync);stop(runner);stop(pgr)
            # Remove the cluster-wide test login only after its connection is closed.
            val("DROP ROLE pe_authenticator;")
        a.out.write_text(json.dumps(report,indent=2)+"\n")
    finally:
        for proc in reversed(children): stop(proc)
        server.shutdown();server.server_close()
        if pg_started or (data/"postmaster.pid").exists():
            command([pg/"pg_ctl","-D",data,"-m","immediate","-w","stop"],env)
