// Run only against the isolated in-memory PostgreSQL provided by PGlite.
// Set PGLITE_MODULE to the absolute path of an installed @electric-sql/pglite module.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const migration = readFileSync(new URL(
  "../supabase/migrations/20261228090000_g4_replace_price_scales_atomic_v1.sql",
  import.meta.url,
), "utf8");
const provider = "00000000-0000-4000-8000-000000000001";
const otherProvider = "00000000-0000-4000-8000-000000000002";
const offer = "00000000-0000-4000-8000-000000000003";
const otherOffer = "00000000-0000-4000-8000-000000000004";

async function fixture() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.proveedores (id uuid PRIMARY KEY, code text NOT NULL);
    CREATE TABLE public.producto_proveedor_ofertas (
      id uuid PRIMARY KEY, proveedor_id uuid NOT NULL REFERENCES public.proveedores(id)
    );
    CREATE TABLE public.producto_precio_escalas (
      id bigserial PRIMARY KEY, oferta_id uuid NOT NULL REFERENCES public.producto_proveedor_ofertas(id),
      proveedor_id uuid NOT NULL REFERENCES public.proveedores(id), min_qty integer NOT NULL,
      max_qty integer, unit_cost numeric NOT NULL, currency text NOT NULL, source_field text,
      UNIQUE (oferta_id, min_qty, source_field)
    );
    GRANT SELECT ON public.proveedores TO service_role;
    GRANT SELECT, UPDATE ON public.producto_proveedor_ofertas TO service_role;
    GRANT SELECT, INSERT, DELETE ON public.producto_precio_escalas TO service_role;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
    INSERT INTO public.proveedores VALUES ('${provider}', 'g4_mx'), ('${otherProvider}', 'cdo_mx');
    INSERT INTO public.producto_proveedor_ofertas VALUES ('${offer}', '${provider}'), ('${otherOffer}', '${otherProvider}');
    INSERT INTO public.producto_precio_escalas (oferta_id, proveedor_id, min_qty, unit_cost, currency, source_field)
    VALUES ('${offer}', '${provider}', 1, 11.16, 'MXN', 'g4_precios_escala'),
           ('${offer}', '${provider}', 500, 10.95, 'MXN', 'g4_precios_escala'),
           ('${offer}', '${provider}', 1, 99, 'MXN', 'otra_fuente'),
           ('${otherOffer}', '${otherProvider}', 1, 5, 'MXN', 'otra_fuente');
  `);
  await db.exec(migration);
  return db;
}
async function invoke(db, tiers, offerId = offer, providerId = provider) {
  return db.query("SELECT public.replace_g4_product_price_scales_v1($1::uuid,$2::uuid,$3::jsonb) AS count",
    [offerId, providerId, JSON.stringify(tiers)]);
}
async function scales(db) {
  return (await db.query(`SELECT oferta_id::text, proveedor_id::text, min_qty, max_qty,
      unit_cost::text, currency, source_field FROM public.producto_precio_escalas
      ORDER BY oferta_id, source_field, min_qty`)).rows;
}
test("reemplazo G4 completo conserva otras fuentes y ofertas", async () => {
  const db = await fixture();
  try {
    await db.exec("SET ROLE service_role");
    const r = await invoke(db, [{ min_qty: 1, unit_cost: 12 }, { min_qty: 250, unit_cost: 10.5 }]);
    assert.equal(r.rows[0].count, 2);
    const rows = await scales(db);
    assert.equal(rows.filter(x => x.source_field === "g4_precios_escala").length, 2);
    assert.equal(rows.filter(x => x.source_field === "otra_fuente").length, 2);
    assert.equal(rows.find(x => x.min_qty === 250).unit_cost, "10.5");
  } finally { await db.close(); }
});
test("entradas inválidas y proveedor distinto conservan la escalera anterior", async () => {
  const db = await fixture();
  try {
    await db.exec("SET ROLE service_role");
    const before = await scales(db);
    for (const tiers of [null, [], {}, [{ min_qty: 0, unit_cost: 1 }],
      [{ min_qty: 1.5, unit_cost: 2 }], [{ min_qty: 1, unit_cost: 0 }],
      [{ min_qty: 1, unit_cost: "2" }], [{ min_qty: 1 }],
      [{ min_qty: 1, unit_cost: 2 }, { min_qty: 1, unit_cost: 3 }]]) {
      await assert.rejects(invoke(db, tiers), e => e.code === "22023");
      assert.deepEqual(await scales(db), before);
    }
    await assert.rejects(invoke(db, [{ min_qty: 1, unit_cost: 2 }], offer, otherProvider),
      e => e.code === "22023");
    await assert.rejects(invoke(db, [{ min_qty: 1, unit_cost: 2 }], otherOffer, otherProvider),
      e => e.code === "22023");
    assert.deepEqual(await scales(db), before);
  } finally { await db.close(); }
});
test("un fallo real de INSERT revierte el DELETE anterior", async () => {
  const db = await fixture();
  try {
    await db.exec(`
      CREATE FUNCTION public.fail_test_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.unit_cost = 999 THEN RAISE EXCEPTION 'fallo de inserción simulado'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER fail_test_insert BEFORE INSERT ON public.producto_precio_escalas
      FOR EACH ROW EXECUTE FUNCTION public.fail_test_insert();
      SET ROLE service_role;
    `);
    const before = await scales(db);
    await assert.rejects(invoke(db, [{ min_qty: 1, unit_cost: 999 }]), /fallo de inserción simulado/);
    assert.deepEqual(await scales(db), before);
  } finally { await db.close(); }
});
test("solo service_role puede ejecutar la función", async () => {
  const db = await fixture();
  try {
    const p = await db.query(`SELECT
      has_function_privilege('anon','public.replace_g4_product_price_scales_v1(uuid,uuid,jsonb)','EXECUTE') AS anon,
      has_function_privilege('authenticated','public.replace_g4_product_price_scales_v1(uuid,uuid,jsonb)','EXECUTE') AS authenticated,
      has_function_privilege('service_role','public.replace_g4_product_price_scales_v1(uuid,uuid,jsonb)','EXECUTE') AS service_role`);
    assert.deepEqual(p.rows[0], { anon: false, authenticated: false, service_role: true });
    await db.exec("SET ROLE authenticated");
    await assert.rejects(invoke(db, [{ min_qty: 1, unit_cost: 2 }]), e => e.code === "42501");
  } finally { await db.close(); }
});

test("una inserción omitida por un trigger también revierte el reemplazo", async () => {
  const db = await fixture();
  try {
    await db.exec(`
      CREATE FUNCTION public.skip_test_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$;
      CREATE TRIGGER skip_test_insert BEFORE INSERT ON public.producto_precio_escalas
      FOR EACH ROW EXECUTE FUNCTION public.skip_test_insert();
      SET ROLE service_role;
    `);
    const before = await scales(db);
    await assert.rejects(invoke(db, [{ min_qty: 1, unit_cost: 10 }]), /cantidad de escalas/);
    assert.deepEqual(await scales(db), before);
  } finally { await db.close(); }
});
