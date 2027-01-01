import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
const read = name => readFile(new URL(name, import.meta.url), "utf8");
const A = "2438f920-0bab-4b63-92d3-7e8f5846bd7c";
const B = "6dfe8a90-ae52-4b9f-8ed1-6db22029de23";
const C = "9e428b46-7bf9-4c2c-8260-272ffdcb70e6";
const BP = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
const FOR = "00000000-0000-4000-8000-000000000002";
const G4 = "00000000-0000-4000-8000-000000000003";
const checks = [];
const check = (name, fn) => { fn(); checks.push(name); };
const rows = async (sql,args=[]) => (await db.query(sql,args)).rows;
const one = async (sql,args=[]) => (await rows(sql,args))[0];
const engine = () => one("SELECT md5(prosrc) AS hash,proacl::text AS acl,prosecdef,provolatile FROM pg_proc WHERE oid='public.calculate_product_price_v2(uuid,integer,uuid)'::regprocedure");
const quote = (id,qty,rule,reference=false) => one(
  reference
    ? "SELECT * FROM public.calculate_product_price_v2_reference($1::uuid,$2::integer,$3::uuid)"
    : "SELECT * FROM public.calculate_product_price_v2($1::uuid,$2::integer,$3::uuid)",
  [id,qty,rule]);
const originals = async () => ({
  sets: await rows("SELECT * FROM public.pricing_rule_sets WHERE id IN ($1,$2) ORDER BY id",[A,B]),
  levels: await rows("SELECT * FROM public.purchase_levels WHERE rule_set_id IN ($1,$2) ORDER BY id",[A,B]),
  tiers: await rows("SELECT * FROM public.margin_tiers WHERE rule_set_id IN ($1,$2) ORDER BY id",[A,B]),
  providers: await rows("SELECT * FROM public.provider_pricing_rules WHERE rule_set_id IN ($1,$2) ORDER BY id",[A,B]),
  release: await rows("SELECT * FROM public.catalog_price_v2_releases ORDER BY id"),
  generations: await rows("SELECT * FROM public.catalog_price_cache_v2_generations ORDER BY id"),
});
async function expectFailure(sql, pattern) {
  try { await db.exec(sql); assert.fail("La operación debía abortar"); }
  catch (e) { assert.match(String(e.message),pattern); }
  finally { await db.exec("ROLLBACK"); }
}
try {
  await db.exec(await read("./fixture.sql"));
  // Extrae únicamente la función histórica, sin ejecutar el resto de la migración.
  const historical = await read("../../supabase/migrations/20260728023213_66b0fb19-1707-42ea-9c59-5674fa85b41b.sql");
  const legacy = historical.match(/CREATE OR REPLACE FUNCTION public\.calculate_product_price_v2\([\s\S]*?\$function\$;/)?.[0];
  assert.ok(legacy, "No se encontró el motor histórico");
  await db.exec(legacy);
  await db.exec("REVOKE ALL ON FUNCTION public.calculate_product_price_v2(uuid,integer,uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.calculate_product_price_v2(uuid,integer,uuid) TO service_role;");
  const preflight = await read("./preflight.sql");
  const install = await read("../../supabase/migrations/20261226230000_pe_d010_pricing_candidate.sql");
  await db.exec("BEGIN READ ONLY");
  const diagnostic = (await one(preflight)).diagnostico;
  await db.exec("COMMIT");
  check("Preflight de solo lectura coincide con la huella de Cloud", () => {
    assert.equal(diagnostic.motor.md5_cuerpo,"56a9e4e66af60c8c089f5e0e4297962f");
    assert.equal(diagnostic.motor.public_execute,false);
    assert.equal(diagnostic.releases_vigentes[0].rule_set_id,B);
  });
  const initial = await originals();
  const oldEngine = await engine();
  const baseline = [];
  for (const rule of [A,B]) for (const id of [BP,FOR,G4]) for (const qty of [1,250,405,687,708,1602,1603,5000]) {
    baseline.push({rule,id,qty,result:await quote(id,qty,rule)});
  }
  await db.exec("UPDATE public.catalog_price_v2_releases SET is_current=false");
  await expectFailure(install,/release vigente distinto/);
  checks.push("Instalación rechaza un release distinto");
  await db.exec("UPDATE public.catalog_price_v2_releases SET is_current=true");
  const changedLegacy = legacy.replace("\nBEGIN\n","\nBEGIN\n  -- huella distinta en prueba\n");
  assert.notEqual(changedLegacy,legacy);
  await db.exec(changedLegacy);
  await expectFailure(install,/motor instalado distinto/);
  const noCandidate = await one("SELECT count(*)::int AS n FROM public.pricing_rule_sets WHERE id=$1",[C]);
  check("Huella distinta revierte toda la instalación", () => assert.equal(noCandidate.n,0));
  await db.exec(legacy);
  await db.exec(install);
  const candidate = await one("SELECT id,is_active FROM public.pricing_rule_sets WHERE id=$1",[C]);
  const counts = await one("SELECT (SELECT count(*)::int FROM public.purchase_levels WHERE rule_set_id=$1) AS levels,(SELECT count(*)::int FROM public.margin_tiers WHERE rule_set_id=$1) AS tiers,(SELECT count(*)::int FROM public.provider_pricing_rules WHERE rule_set_id=$1) AS providers",[C]);
  const afterEngine = await engine();
  check("Versión candidata inactiva y completa", () => {
    assert.equal(candidate.is_active,false);
    assert.deepEqual(counts,{levels:6,tiers:12,providers:3});
  });
  const afterOriginals = await originals();
  check("Conjuntos originales y release intactos", () => assert.deepEqual(afterOriginals,initial));
  check("Motor conserva ACL, seguridad y volatilidad", () => {
    assert.notEqual(afterEngine.hash,oldEngine.hash); assert.equal(afterEngine.acl,oldEngine.acl);
    assert.equal(afterEngine.prosecdef,true); assert.equal(afterEngine.provolatile,"s");
  });
  for (const sample of baseline) {
    const result = await quote(sample.id,sample.qty,sample.rule);
    assert.deepEqual(result,sample.result);
  }
  checks.push("48 resultados históricos idénticos antes y después");
  await expectFailure(install,/versión candidata ya existe/);
  checks.push("Repetición rechazada sin duplicar reglas");
  const canonical = await read("../../supabase/migrations/20260927110000_fix_v2_tier_selection_by_purchase_base.sql");
  const ref = canonical.slice(canonical.indexOf("CREATE OR REPLACE FUNCTION public.calculate_product_price_v2("),canonical.indexOf("REVOKE ALL ON FUNCTION"))
    .replace("public.calculate_product_price_v2(","public.calculate_product_price_v2_reference(");
  assert.ok(ref.includes("RETURN NEXT"));
  await db.exec(ref);
  for (const id of [BP,FOR,G4]) for (const qty of [1,250,405,686,687,708,1602,1603,5000,55000]) {
    assert.deepEqual(await quote(id,qty,C),await quote(id,qty,C,true));
  }
  checks.push("30 resultados candidatos coinciden con el motor canónico");
  const bp = await quote(BP,687,C);
  check("BP190 con CDO 1.03", () => {
    assert.equal(bp.status,"valid"); assert.equal(bp.minimum_quantity,687);
    assert.equal(Number(bp.adjusted_unit_cost),2.1836);
    assert.equal(Number(bp.unit_price_mxn),3.82); assert.equal(Number(bp.subtotal_mxn),2624.34);
  });
  for (const [level,threshold] of [[1,1500],[2,3500],[3,6000],[4,15000],[5,25000],[6,55000]]) {
    const qty = Math.ceil(threshold/103);
    const at = await quote(FOR,qty,C), before = await quote(FOR,qty-1,C);
    check("Frontera " + level, () => {
      assert.equal(at.applied_level,level);
      if (level===1) assert.equal(before.status,"below_minimum");
      else assert.equal(before.applied_level,level-1);
    });
  }
  const for250 = await quote(FOR,250,C), forMin = await quote(FOR,15,C);
  check("La tarjeta debe usar el precio al mínimo", () => {
    assert.equal(for250.minimum_quantity,15);
    assert.equal(Number(for250.unit_price_mxn),126.69);
    assert.equal(Number(forMin.unit_price_mxn),180.25);
  });
  const g4 = await quote(G4,250,C);
  check("G4 conserva configuración y override", () => {
    assert.equal(Number(g4.applied_unit_cost),8); assert.equal(Number(g4.applied_multiplier),1.85);
  });
  const prev = await quote(BP,1602,C), next = await quote(BP,1603,C);
  check("Riesgo de subtotal descendente permanece visible", () => {
    assert.equal(Number(prev.subtotal_mxn),6119.64); assert.equal(Number(next.subtotal_mxn),5418.14);
  });
  console.log(JSON.stringify({result:"PASS",checks:checks.length,checksPassed:checks,
    bp190:{minimum:bp.minimum_quantity,unit:bp.unit_price_mxn,subtotal:bp.subtotal_mxn},
    warning:"La escala actual conserva saltos descendentes de subtotal."},null,2));
} finally {
  await db.close();
}
