import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Ejecuta el manejador Edge con un cliente de datos simulado, sin red.
const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(process.env.PE_TEST_MODULES || root, "package.json"));
const ts = require("typescript");
const zod = require("zod");
const edge = resolve(root,"../../supabase/functions/recompute-catalog-price-cache-v2");
const B = "6dfe8a90-ae52-4b9f-8ed1-6db22029de23";
const C = "9e428b46-7bf9-4c2c-8260-272ffdcb70e6";
const BP = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
const OTHER = "00000000-0000-4000-8000-000000000002";
const data = {
  pricing_rule_sets: [
    {id:B,version:"2026-01-v2-draft",is_active:false},
    {id:C,version:"2026-01-d010-candidate",is_active:false},
  ],
  productos_b2b: [{id:BP},{id:OTHER}],
  catalog_price_cache: [{producto_b2b_id:BP},{producto_b2b_id:OTHER}],
  catalog_price_cache_v2_generations: [],
  catalog_price_cache_v2_shadow: [],
};
const writes = [], calls = [];
class Query {
  constructor(table) { this.table=table; this.filters=[]; this.action="select"; this.singleResult=false; }
  select(_columns,options={}) { this.options=options; return this; }
  eq(k,v) { this.filters.push(r=>r[k]===v); return this; }
  in(k,v) { this.filters.push(r=>v.includes(r[k])); return this; }
  not(k,op,v) { assert.equal(op,"is"); this.filters.push(r=>r[k]!==v); return this; }
  gt(k,v) { this.filters.push(r=>r[k]>v); return this; }
  order(k) { this.orderKey=k; return this; }
  limit(n) { this.limitValue=n; return this; }
  maybeSingle() { this.singleResult=true; return this; }
  single() { this.singleResult=true; return this; }
  insert(row) { this.action="insert"; this.value=row; return this; }
  update(row) { this.action="update"; this.value=row; return this; }
  upsert(rows) { this.action="upsert"; this.value=rows; return this; }
  async execute() {
    const table=data[this.table];
    assert.ok(table, "Tabla inesperada: "+this.table);
    let selected=table.filter(r=>this.filters.every(f=>f(r)));
    if(this.orderKey) selected.sort((a,b)=>String(a[this.orderKey]).localeCompare(String(b[this.orderKey])));
    const count=selected.length;
    if(this.limitValue) selected=selected.slice(0,this.limitValue);
    if(this.action==="insert") {
      const row={id:"00000000-0000-4000-8000-000000000099",...this.value};
      table.push(row); writes.push([this.table,"insert"]); selected=[row];
    } else if(this.action==="update") {
      selected.forEach(r=>Object.assign(r,this.value)); writes.push([this.table,"update"]);
    } else if(this.action==="upsert") {
      table.push(...this.value); writes.push([this.table,"upsert"]); selected=[];
    }
    return {data:this.singleResult?(selected[0]??null):selected,error:null,count};
  }
  then(ok,bad) { return this.execute().then(ok,bad); }
}
const client = {
  from: table=>new Query(table),
  auth:{getUser:async token=>({data:{user:{id:token}},error:null})},
  rpc:async (name,args)=>{
    calls.push([name,args]);
    if(name==="is_staff") return {data:args._uid==="staff",error:null};
    if(name==="calculate_product_price_v2") {
      // Misma escala sintética que fixture.sql, con dos niveles comerciales.
      if(args.p_rule_set_id===C && args.p_producto_b2b_id===OTHER) {
        const q=args.p_quantity;
        return {data:[q<15
          ? {status:"below_minimum",minimum_quantity:15,unit_price_mxn:null}
          : {status:"valid",minimum_quantity:15,unit_price_mxn:q>=250?"126.69":"180.25"}],error:null};
      }
      return {data:[args.p_quantity<687
        ? {status:"below_minimum",minimum_quantity:687,unit_price_mxn:null}
        : {status:"valid",minimum_quantity:687,unit_price_mxn:"3.82"}],error:null};
    }
    throw new Error("RPC inesperado: "+name);
  },
};
let handler;
const deno={
  env:{get:k=>({SUPABASE_URL:"https://example.invalid",SUPABASE_SERVICE_ROLE_KEY:"test-service",SUPABASE_ANON_KEY:"test-anon"})[k]},
  serve:fn=>{handler=fn;},
};
const modules=new Map();
function load(file) {
  if(modules.has(file)) return modules.get(file).exports;
  const module={exports:{}};
  modules.set(file,module);
  const source=readFileSync(resolve(edge,file),"utf8");
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(compiled.diagnostics?.length??0,0);
  function localRequire(name) {
    if(name==="npm:@supabase/supabase-js@2") return {createClient:()=>client};
    if(name==="https://esm.sh/zod@3.23.8") return zod;
    if(name.startsWith("./") && name.endsWith(".ts")) return load(basename(name));
    throw new Error("Import inesperado: "+name);
  }
  vm.runInNewContext(compiled.outputText,{
    module,exports:module.exports,require:localRequire,Deno:deno,Request,Response,crypto,
    console:{log(){},error(){}},Date,
  },{filename:file});
  return module.exports;
}
load("index.ts");
assert.equal(typeof handler,"function");
async function invoke(body,token="staff") {
  const res=await handler(new Request("https://example.invalid",{
    method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body),
  }));
  return {status:res.status,body:await res.json()};
}
const base={mode:"dry_run",idempotency_key:"pe-d010-test-001",product_ids:[BP]};
let r=await invoke({...base,pricing_profile:"d010_candidate"},"visitor");
assert.equal(r.status,403);
r=await invoke({...base,pricing_profile:"d010_candidate"});
assert.equal(r.status,200); assert.equal(r.body.writes,0); assert.equal(writes.length,0);
assert.ok(calls.some(([n])=>n==="calculate_product_price_v2"));
assert.ok(calls.filter(([n])=>n==="calculate_product_price_v2").every(([,a])=>a.p_rule_set_id===C));
calls.length=0;
r=await invoke(base);
assert.equal(r.status,200); assert.equal(writes.length,0);
assert.ok(calls.some(([n])=>n==="calculate_product_price_v2"));
assert.ok(calls.filter(([n])=>n==="calculate_product_price_v2").every(([,a])=>a.p_rule_set_id===B));
r=await invoke({mode:"dry_run",idempotency_key:"pe-d010-test-002",pricing_profile:"d010_candidate"});
assert.equal(r.status,400); assert.equal(writes.length,0);
r=await invoke({...base,mode:"shadow_write",pricing_profile:"d010_candidate"});
assert.equal(r.status,400); assert.equal(writes.length,0);
r=await invoke({...base,idempotency_key:"wrong-key",pricing_profile:"d010_candidate"});
assert.equal(r.status,400); assert.equal(writes.length,0);
calls.length=0;
const shadow={mode:"shadow_write",idempotency_key:"pe-d010-shadow-001",pricing_profile:"d010_candidate"};
r=await invoke(shadow);
assert.equal(r.status,200); assert.equal(r.body.status,"certified");
assert.equal(data.catalog_price_cache_v2_generations[0].rule_set_id,C);
assert.equal(data.catalog_price_cache_v2_shadow.length,2);
assert.ok(data.catalog_price_cache_v2_shadow.every(x=>x.rule_set_id===C && x.calculation_version==="v2-shadow-d010"));
const otherShadow=data.catalog_price_cache_v2_shadow.find(x=>x.product_id===OTHER);
assert.equal(otherShadow.minimum_quantity,15);
assert.equal(otherShadow.price_before_tax_mxn,180.25,"El precio de la tarjeta debe corresponder al mínimo");
assert.ok(calls.some(([name,a])=>name==="calculate_product_price_v2" && a.p_producto_b2b_id===OTHER && a.p_quantity===15));
const n=writes.length;
r=await invoke(shadow);
assert.equal(r.status,200); assert.equal(r.body.reused,true); assert.equal(writes.length,n);
r=await invoke({mode:"shadow_write",idempotency_key:shadow.idempotency_key});
assert.equal(r.status,409);
assert.ok(writes.every(([table])=>table==="catalog_price_cache_v2_generations" || table==="catalog_price_cache_v2_shadow"));
console.log("PASS: manejador Edge simulado, autorización, rutas, dry-run sin escrituras, shadow e idempotencia.");
