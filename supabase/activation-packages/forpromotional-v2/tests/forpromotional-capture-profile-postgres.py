#!/usr/bin/env python3
"""ForPromotional capture profiler. Disposable local PostgreSQL and HTTP only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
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
p.add_argument("--nested-plans", action="store_true")
p.add_argument("--stress", action="store_true")
args = p.parse_args()
http_open = build_opener(ProxyHandler({})).open
repo = args.repo.resolve()
pkg = repo / "supabase/activation-packages/forpromotional-v2"
mig = repo / "drizzle/migrations"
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
    ("200_flat",200,0,1,0),
    ("1815_flat",1815,0,1,0),
    ("1815_wide",1815,12,1,70),
    ("1815_deep",1815,4,3,70),
    ("4250_wide",4250,12,1,167),
]
if args.stress:
    scenarios.extend([("1815_stress",1815,48,3,70),("4250_stress",4250,36,3,167)])
report = {"conditions": {"postgres": "17.6", "postgrest": "13.0.7",
          "timeouts_ms": {"baseline": 15000, "lock_experiment": 1500},
          "data": "synthetic; source_rows in production is not a provider record count",
          "http": "real POST to loopback PostgREST, one pooled connection, service_role",
          "direct": "psql EXPLAIN ANALYZE with identical stored jsonb, transaction rolled back"},
          "scenarios": [], "profiles": [], "locks": [], "pool_reuse": [], "plans": [], "microbench": []}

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
    def capture(candidate, claim, label):
        return ("SELECT public.pe_forpromotional_capture_source_v1("+lit(candidate)+"::uuid,"+
                lit(claim)+"::uuid,fingerprint,records,manifest) FROM public.pe_profile_payload WHERE label="+lit(label)+";")
    def direct(candidate, claim, label, nested=False, settings=""):
        pre = "BEGIN; SET LOCAL statement_timeout='120s'; "+settings+" "
        if nested:
            pre += ("LOAD 'auto_explain'; SET LOCAL auto_explain.log_min_duration='25ms'; "
                    "SET LOCAL auto_explain.log_nested_statements=on; SET LOCAL auto_explain.log_analyze=on; "
                    "SET LOCAL auto_explain.log_timing=off; SET LOCAL auto_explain.log_buffers=on; "
                    "SET LOCAL auto_explain.log_format=json; SET LOCAL auto_explain.log_level=notice; ")
        r = sql(pre+"SET LOCAL ROLE service_role; EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) "+
                capture(candidate,claim,label)+" ROLLBACK;")
        plan = json.loads(r.stdout.strip())[0]
        stages = [{"function":a,"stage":b,"ms":float(c)} for a,b,c in
                  re.findall(r"PE_PROFILE\|([^|]+)\|([^|]+)\|([0-9.]+)",r.stderr)]
        plans = []
        if nested:
            dec = json.JSONDecoder()
            for match in re.finditer(r"duration: ([0-9.]+) ms\s+plan:\s*",r.stderr):
                try:
                    obj,_ = dec.raw_decode(r.stderr[match.end():])
                    nodes = []
                    def visit(n):
                        if "Node Type" in n:
                            nodes.append({k:n[k] for k in ("Node Type","Actual Rows","Actual Loops",
                              "Rows Removed by Join Filter","Rows Removed by Filter","Temp Read Blocks",
                              "Temp Written Blocks","Shared Hit Blocks","Shared Read Blocks") if k in n})
                        for child in n.get("Plans",[]): visit(child)
                    visit(obj.get("Plan",{}))
                    plans.append({"ms":float(match[1]),"query":obj.get("Query Text","")[:900],
                                  "nodes":nodes[:35]})
                except (ValueError,TypeError):
                    continue
            plans.sort(key=lambda x:-x["ms"])
        return {"execution_ms":plan["Execution Time"],
                "shared_hit_blocks":plan["Plan"].get("Shared Hit Blocks",0),
                "temp_written_blocks":plan["Plan"].get("Temp Written Blocks",0),
                "stages":stages,"nested_plans":plans[:12]}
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
    def body_for(candidate,claim,payload):
        return json.dumps({"p_candidate_id":candidate,"p_claim_id":claim,
          "p_fingerprint":payload["fingerprint"],"p_records":payload["records"],
          "p_manifest":payload["manifest"]},ensure_ascii=False,separators=(",",":")).encode()
    def free_port():
        with socket.socket() as s:
            s.bind(("127.0.0.1",0))
            return s.getsockname()[1]
    proc = None
    port = free_port()
    cfg = root/"postgrest.conf"
    uri = "postgresql://pe_authenticator@/postgres?"+urlencode({"host":str(sock),"port":5432})
    cfg.write_text("db-uri = "+json.dumps(uri)+"\ndb-schemas = \"public\"\n"
                   "db-anon-role = \"service_role\"\ndb-pool = 1\n"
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
    def instrument(signature, name, replacements):
        definition = val("SELECT pg_get_functiondef("+lit(signature)+"::regprocedure);")
        assert definition.count("DECLARE")==1,(name,"DECLARE")
        changed = definition.replace("DECLARE","DECLARE\n  v_pe_mark timestamptz := clock_timestamp();",1)
        for anchor,stage in replacements:
            assert changed.count(anchor)==1,(name,stage,changed.count(anchor))
            mark = ("\n  RAISE NOTICE 'PE_PROFILE|"+name+"|"+stage+"|%', "
                    "round(extract(epoch from (clock_timestamp()-v_pe_mark))*1000,3);"
                    "\n  v_pe_mark := clock_timestamp();")
            changed = changed.replace(anchor,mark+"\n"+anchor if stage=="lock_lookup" else anchor+mark,1)
        sql(changed+";",single=True)
        return definition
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
        report["postgrest_context"]=start_http()
        assert report["postgrest_context"]["role"]=="service_role"
        assert report["postgrest_context"]["timeout"]=="15s",report["postgrest_context"]
        for label,n,fields,depth,dup in scenarios:
            payload=payloads[label]
            candidate,run_id,claim=begin("baseline-"+label)
            direct_result=direct(candidate,claim,label)
            t=time.perf_counter()
            body=body_for(candidate,claim,payload)
            encode_ms=round((time.perf_counter()-t)*1000,3)
            first=http(port,"pe_forpromotional_capture_source_v1",body)
            if first["status"]==200:
                assert first["body"]=={"ok":True,"idempotent":False},first
                retry=http(port,"pe_forpromotional_capture_source_v1",body)
                assert retry["status"]==200 and retry["body"]["idempotent"] is True,retry
            else:
                assert first["body"].get("code")=="57014",first
                assert val("SELECT count(*) FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id="+lit(candidate)+"::uuid;")=="0"
                retry={"wall_ms":None}
            row={"label":label,"records":n,"unique":n-dup,"extra_fields":fields,"depth":depth,
                 "request_bytes":len(body),"encode_ms":encode_ms,"direct":direct_result["execution_ms"],
                 "direct_buffers":direct_result["shared_hit_blocks"],"http_first_ms":first["wall_ms"],
                 "http_retry_ms":retry["wall_ms"],"http_status":first["status"]}
            report["scenarios"].append(row)
            print("BASE",json.dumps(row),flush=True)
            pause(candidate,run_id)
        report["postgrest_context_after"]=http(port,"pe_profile_context",b"{}")["body"]
        assert report["postgrest_context"]["pid"]==report["postgrest_context_after"]["pid"]
        # Reuse the same PostgREST backend across more than five fresh captures.
        for i in range(8):
            candidate,run_id,claim=begin("pool-"+str(i))
            result=http(port,"pe_forpromotional_capture_source_v1",body_for(candidate,claim,payloads["1815_wide"]))
            assert result["status"]==200 and result["body"]["idempotent"] is False,result
            context=http(port,"pe_profile_context",b"{}")["body"]
            assert context["pid"]==report["postgrest_context"]["pid"]
            report["pool_reuse"].append({"iteration":i+1,"http_ms":result["wall_ms"],"pid":context["pid"]})
            pause(candidate,run_id)
        print("POOL",json.dumps(report["pool_reuse"]),flush=True)
        stop_http()
        # Compare explicit plan-cache and memory settings without altering installed definitions.
        for label in ("1815_wide","4250_wide"):
            candidate,run_id,claim=begin("plan-"+label)
            for setting in ("SET LOCAL plan_cache_mode=force_custom_plan;",
                            "SET LOCAL plan_cache_mode=force_generic_plan;",
                            "SET LOCAL work_mem='64kB';",
                            "SET LOCAL work_mem='64MB';"):
                r=direct(candidate,claim,label,settings=setting)
                report["plans"].append({"label":label,"setting":setting,
                    "execution_ms":r["execution_ms"],"temp_written_blocks":r["temp_written_blocks"]})
            pause(candidate,run_id)
        # Isolate grouping and canonical hashing using the same stored synthetic records.
        for label in ("1815_flat","1815_wide","1815_deep","4250_wide"):
            base=("WITH grouped AS MATERIALIZED (SELECT public.pe_forpromotional_variant_key_v3(r.value) AS k,"
                  "jsonb_agg(r.value ORDER BY r.ord) AS items FROM public.pe_profile_payload p "
                  "CROSS JOIN LATERAL jsonb_array_elements(p.records) WITH ORDINALITY r(value,ord) "
                  "WHERE p.label="+lit(label)+" GROUP BY public.pe_forpromotional_variant_key_v3(r.value)) ")
            probes={
                "payload_hash":"SELECT encode(sha256(convert_to(jsonb_build_array(records,manifest)::text,'UTF8')),'hex') FROM public.pe_profile_payload WHERE label="+lit(label),
                "group":"SELECT sum(jsonb_array_length(items)) FROM grouped",
                "group_and_hash":"SELECT sum(length(public.pe_forpromotional_variant_hash_v3(k,items))) FROM grouped",
            }
            for name,q in probes.items():
                if name!="payload_hash": q=base+q
                raw=val("BEGIN; SET LOCAL statement_timeout='120s'; SET LOCAL track_functions='none'; "
                        "EXPLAIN (ANALYZE,BUFFERS,TIMING OFF,FORMAT JSON) "+q+"; ROLLBACK;")
                plan=json.loads(raw)[0]
                report["microbench"].append({"label":label,"stage":name,
                   "execution_ms":plan["Execution Time"],
                   "temp_written_blocks":plan["Plan"].get("Temp Written Blocks",0)})
        print("PLANS",json.dumps(report["plans"]),flush=True)
        print("MICRO",json.dumps(report["microbench"]),flush=True)
        cap_sig="public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)"
        bind_sig="public.pe_forpromotional_bind_snapshot_v3(uuid,integer,text,integer,integer,integer,integer,jsonb)"
        assert_sig="public.pe_forpromotional_assert_manifest_v3(uuid,integer,text,integer,integer,integer)"
        originals=[]
        # Mark new-capture path after the existing snapshot branch.
        originals.append(instrument(cap_sig,"capture",[
            ("v_payload_hash := encode(sha256(convert_to(jsonb_build_array(p_records, p_manifest)::text, 'UTF8')), 'hex');","payload_hash"),
            ("  IF p_claim_id IS NULL OR NOT EXISTS (","lock_lookup"),
            ("p_candidate_id, 3, p_fingerprint, v_records, v_unique, v_records - v_unique, 0, p_manifest\n  );","binder_inclusive"),
            ("v_records, v_unique, v_records - v_unique);","snapshot_insert"),
            ("GET DIAGNOSTICS v_inserted = ROW_COUNT;","group_hash_rows_insert")]))
        originals.append(instrument(bind_sig,"binder",[
            ("FROM jsonb_to_recordset(p_manifest) AS m(variant_key text, variant_hash text, api_occurrences integer);","manifest_insert"),
            ("p_candidate_id, p_fingerprint_version, p_fingerprint, p_record_count, p_unique_count, p_duplicate_count\n    );","manifest_assert"),
            ("WHERE id = p_candidate_id;","candidate_update_including_trigger")]))
        originals.append(instrument(assert_sig,"assert_manifest",[
            ("WHERE m.candidate_id = p_candidate_id;","scan_sort_hash")]))
        for label in ("1815_flat","1815_wide","1815_deep","4250_wide"):
            candidate,run_id,claim=begin("profile-"+label)
            result=direct(candidate,claim,label,nested=args.nested_plans and label in ("1815_wide","4250_wide"))
            result["label"]=label
            report["profiles"].append(result)
            print("PROFILE",label,result["execution_ms"],json.dumps(result["stages"]),flush=True)
            pause(candidate,run_id)
        for definition in originals:
            sql(definition+";",single=True)
        # Local lock experiment. Both lock types can produce the same timeout text.
        val("ALTER ROLE service_role SET statement_timeout='1500ms';")
        report["lock_context"]=start_http()
        assert report["lock_context"]["timeout"]=="1500ms"
        for kind in ("candidate_row","manifest_table"):
            candidate,run_id,claim=begin("lock-"+kind)
            payload=payloads["1815_flat"]
            body=body_for(candidate,claim,payload)
            holder=subprocess.Popen(list(map(str,psql)),stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,text=True,env=env,bufsize=1)
            try:
                lock = ("SELECT id FROM public.forpromotional_atomic_candidates WHERE id="+lit(candidate)+"::uuid FOR UPDATE;"
                        if kind=="candidate_row" else
                        "LOCK TABLE public.forpromotional_atomic_snapshot_variants IN ACCESS EXCLUSIVE MODE;")
                holder.stdin.write("BEGIN;\n"+lock+"\nSELECT 'PE_LOCK_READY';\n")
                holder.stdin.flush()
                while True:
                    line=holder.stdout.readline()
                    if not line:
                        raise RuntimeError("Lock holder failed: "+holder.stderr.read())
                    if line.strip()=="PE_LOCK_READY":
                        break
                with ThreadPoolExecutor(max_workers=1) as pool:
                    future=pool.submit(http,port,"pe_forpromotional_capture_source_v1",body)
                    seen=[]
                    for _ in range(30):
                        seen=query("""SELECT coalesce(jsonb_agg(jsonb_build_object(
                          'wait_type',wait_event_type,'wait',wait_event,'blockers',cardinality(pg_blocking_pids(pid)))),'[]')
                          FROM pg_stat_activity WHERE usename='pe_authenticator' AND wait_event_type='Lock';""")
                        if seen or future.done(): break
                        time.sleep(0.04)
                    result=future.result(timeout=20)
                assert result["status"]>=400 and result["body"].get("code")=="57014",result
                assert seen,(kind,"no lock observed")
                assert val("SELECT count(*) FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id="+
                           lit(candidate)+"::uuid;")=="0"
                report["locks"].append({"kind":kind,"http_ms":result["wall_ms"],"error":result["body"],
                                        "observed":seen,"no_partial_snapshot":True})
            finally:
                holder.stdin.write("ROLLBACK;\n\\q\n")
                holder.stdin.flush()
                holder.wait(timeout=10)
            success=http(port,"pe_forpromotional_capture_source_v1",body)
            assert success["status"]==200 and success["body"]["idempotent"] is False,success
            retry=http(port,"pe_forpromotional_capture_source_v1",body)
            assert retry["status"]==200 and retry["body"]["idempotent"] is True,retry
            pause(candidate,run_id)
        print("LOCKS",json.dumps(report["locks"]),flush=True)
    finally:
        stop_http()
        if started or (data/"postmaster.pid").exists():
            run([pg/"pg_ctl","-D",data,"-m","immediate","-w","stop"],env)
if args.out:
    args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
