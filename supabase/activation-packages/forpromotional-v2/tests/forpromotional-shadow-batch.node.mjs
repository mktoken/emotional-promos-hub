// Node 22+ with --experimental-strip-types. No network or database required.
import test from "node:test";
import assert from "node:assert/strict";
import { stageForPromotionalShadowPage } from "../../../functions/_shared/forpromotional-shadow-batch.ts";
import { reconcileForPromotionalItems } from "../../../functions/_shared/forpromotional-reconciliation.ts";

const tableNames = [
  "provider_raw_products", "producto_proveedor_ofertas", "producto_precio_escalas",
  "producto_proveedor_stock", "producto_b2b_oferta_map", "catalog_price_cache_v2_shadow",
  "forpromotional_atomic_variant_shadow", "forpromotional_atomic_cost_shadow",
  "forpromotional_atomic_exceptions",
];

function fixture(n) {
  const items = Array.from({ length: n }, (_, i) => {
    const k = String(i + 1).padStart(6, "0");
    return { id_articulo: "TEST" + k, id_artd: "D" + k, modelo: "MODELO " + k,
      color: "AZUL", talla: "", precio: 100, precio_desc: 75, opc_promo: "N",
      opc_unico: "N", inventario: 42, categoria: "C" };
  });
  const variants = reconcileForPromotionalItems(items).variants;
  const tables = Object.fromEntries(tableNames.map((t) => [t, []]));
  for (const [i, v] of variants.entries()) {
    const raw = "raw-" + i, offer = "offer-" + i, product = "product-" + i;
    tables.provider_raw_products.push({ id: raw, proveedor_id: "provider", provider_sku: v.providerSku });
    tables.producto_proveedor_ofertas.push({ id: offer, provider_raw_product_id: raw,
      proveedor_id: "provider", variant_sku: v.variantSku, color_code: "", activo: true,
      color_nombre: "AZUL", modelo: v.item.modelo, talla: "" });
    tables.producto_precio_escalas.push({ id: "scale-" + i, oferta_id: offer, proveedor_id: "provider", min_qty: 1, max_qty: null });
    tables.producto_proveedor_stock.push({ id: "stock-" + i, oferta_id: offer, proveedor_id: "provider" });
    tables.producto_b2b_oferta_map.push({ oferta_id: offer, producto_b2b_id: product, provider_code: "forpromotional" });
    tables.catalog_price_cache_v2_shadow.push({ product_id: product, generation_id: "base" });
  }
  return { items, variants, tables };
}

function database(tables, { cap = 500, fail, unstable } = {}) {
  const calls = [];
  return { calls, from(table) {
    assert.ok(tableNames.includes(table), "unexpected table: " + table);
    const filters = [], orders = [];
    const q = {
      select() { return q; },
      in(key, values) { assert.ok(values.every((v) => /^[A-Za-z0-9_-]+$/.test(v))); filters.push((r) => values.includes(r[key])); return q; },
      eq(key, value) { filters.push((r) => r[key] === value); return q; },
      order(key) { orders.push(key); return q; },
      async range(start, end) {
        calls.push({ op: "read", table, start });
        if (fail === table) return { error: { message: "injected failure" } };
        const result = tables[table].filter((r) => filters.every((f) => f(r)));
        result.sort((a, b) => {
          for (const key of orders) {
            const cmp = String(a[key]).localeCompare(String(b[key]));
            if (cmp) return cmp;
          }
          return 0;
        });
        return { data: result.slice(start, Math.min(end + 1, start + cap)),
          count: result.length + (unstable === table && start > 0 ? 1 : 0), error: null };
      },
      async upsert(rows, { onConflict }) {
        assert.ok(["forpromotional_atomic_variant_shadow", "forpromotional_atomic_cost_shadow",
          "forpromotional_atomic_exceptions"].includes(table), "write outside private staging");
        calls.push({ op: "write", table, count: rows.length });
        if (fail === table) return { error: { message: "injected failure" } };
        const keys = onConflict.split(",");
        for (const row of rows) {
          const existing = tables[table].find((r) => keys.every((k) => r[k] === row[k]));
          if (existing) {
            const stable = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !["api_seen_at","updated_at"].includes(k)));
            if (JSON.stringify(stable(existing)) !== JSON.stringify(stable(row))) {
              return { error: { message: "retry differs" } };
            }
          } else tables[table].push(row);
        }
        return { error: null };
      },
    };
    return q;
  } };
}

function stage(db, variants) {
  return stageForPromotionalShadowPage({ db, variants, candidateId: "candidate",
    providerId: "provider", baseGenerationId: "base", fingerprintVersion: 3,
    fingerprint: "a".repeat(64) });
}

test("grouped writes preserve variant evidence and costs, and retries are idempotent", async () => {
  const f = fixture(200), db = database(f.tables);
  const result = await stage(db, f.variants);
  assert.deepEqual(result, { staged: 200, privateStaged: 200, exceptions: 0, exceptionReasons: {} });
  assert.equal(f.tables.forpromotional_atomic_variant_shadow.length, 200);
  assert.equal(f.tables.forpromotional_atomic_cost_shadow.length, 200);
  for (const row of f.tables.forpromotional_atomic_variant_shadow) {
    assert.equal(row.publication_state, "publishable");
    assert.equal(row.fingerprint_version, 3);
    assert.equal(row.control_data.variant_evidence.variant_key, row.variant_key);
    assert.equal(row.control_data.variant_evidence.raw_records.length, 1);
  }
  const writes = db.calls.filter((c) => c.op === "write");
  assert.equal(writes.length, 4);
  assert.ok(writes.slice(0, 2).every((c) => c.table === "forpromotional_atomic_variant_shadow"));
  assert.ok(db.calls.length < 60, "requests must be bounded per page");
  await stage(db, f.variants);
  assert.equal(f.tables.forpromotional_atomic_variant_shadow.length, 200);
  assert.equal(f.tables.forpromotional_atomic_cost_shadow.length, 200);
});

test("missing, ambiguous, unpublished and incompatible records retain their states", async () => {
  const f = fixture(9), t = f.tables;
  t.provider_raw_products.splice(0, 1);
  t.provider_raw_products.push({ ...t.provider_raw_products[0], id: "duplicate-raw" });
  t.producto_proveedor_ofertas = t.producto_proveedor_ofertas.filter((r) => r.id !== "offer-2");
  t.producto_proveedor_ofertas.find((r) => r.id === "offer-3").modelo = "WRONG";
  t.producto_b2b_oferta_map = t.producto_b2b_oferta_map.filter((r) => r.oferta_id !== "offer-4");
  t.producto_b2b_oferta_map.push({ oferta_id: "offer-5", producto_b2b_id: "other", provider_code: "forpromotional" });
  t.producto_precio_escalas.push({ id: "extra", oferta_id: "offer-6", proveedor_id: "provider", min_qty: 1, max_qty: null });
  t.catalog_price_cache_v2_shadow = t.catalog_price_cache_v2_shadow.filter((r) => r.product_id !== "product-7");
  t.producto_proveedor_stock.push({ id: "extra", oferta_id: "offer-8", proveedor_id: "provider" });
  const db = database(t, { cap: 2 });
  const result = await stage(db, f.variants);
  assert.equal(result.staged, 0);
  assert.equal(result.privateStaged, 9);
  assert.deepEqual(result.exceptionReasons, { raw_product_not_unique: 1,
    offer_variant_identity_mismatch: 1, public_mapping_not_unique: 1,
    public_offer_not_atomic_compatible: 2, public_product_not_in_base_generation: 1 });
  const states = Object.fromEntries(t.forpromotional_atomic_variant_shadow.map((r) => [r.offer_id ?? r.variant_key, r.publication_state]));
  assert.equal(states["offer-4"], "unpublished");
  assert.equal(states["FP|TEST000001|D000001|MODELO_000001|AZUL|"], "api_only");
  assert.equal(states["FP|TEST000003|D000003|MODELO_000003|AZUL|"], "api_only");
  assert.equal(t.forpromotional_atomic_exceptions.length, 6);
});

test("pagination follows the server cap and rejects unstable or failed reads", async () => {
  const f = fixture(5);
  const db = database(f.tables, { cap: 2, unstable: "provider_raw_products" });
  await assert.rejects(stage(db, f.variants), /incomplete or unstable lookup/);
  assert.equal(f.tables.forpromotional_atomic_variant_shadow.length, 0);
  const bad = database(f.tables, { fail: "producto_proveedor_stock" });
  await assert.rejects(stage(bad, f.variants), /shadow stock lookup: injected failure/);
  assert.equal(f.tables.forpromotional_atomic_cost_shadow.length, 0);
});

test("write failures stop before costs and no published tables are written", async () => {
  const f = fixture(4), db = database(f.tables, { fail: "forpromotional_atomic_variant_shadow" });
  await assert.rejects(stage(db, f.variants), /variant shadow write: injected failure/);
  assert.equal(db.calls.some((c) => c.op === "write" && c.table === "forpromotional_atomic_cost_shadow"), false);
});

test("duplicate variant keys are rejected before any writes", async () => {
  const f = fixture(2), db = database(f.tables);
  await assert.rejects(stage(db, [f.variants[0], f.variants[0]]), /duplicate shadow variant key/);
  assert.equal(db.calls.some((c) => c.op === "write"), false);
});

test("invalid and conflicting variants preserve private evidence without preparing costs", async () => {
  const f = fixture(2), db = database(f.tables);
  f.variants[0].invalidReason = "invalid_api_stock";
  f.variants[0].stockQty = null;
  f.variants[1].conflictFields = ["unit_cost"];
  const result = await stage(db, f.variants);
  assert.equal(result.staged, 0);
  assert.equal(result.privateStaged, 2);
  assert.deepEqual(result.exceptionReasons, { invalid_api_stock: 1, duplicate_variant_conflict: 1 });
});

test("unusual provider SKUs use exact equality filters", async () => {
  const f = fixture(1);
  const item = { ...f.items[0], id_articulo: 'TEST, "B"\\C' };
  const v = reconcileForPromotionalItems([item]).variants[0];
  f.tables.provider_raw_products[0].provider_sku = v.providerSku;
  f.tables.producto_proveedor_ofertas[0].variant_sku = v.variantSku;
  const result = await stage(database(f.tables), [v]);
  assert.equal(result.staged, 1);
  assert.equal(f.tables.forpromotional_atomic_variant_shadow[0].provider_sku, v.providerSku);
});

test("lookup concurrency is bounded across all tables", async () => {
  const f = fixture(200), base = database(f.tables);
  let active = 0, peak = 0;
  const db = { from(table) {
    const q = base.from(table), range = q.range.bind(q);
    q.range = async (...args) => {
      active++; peak = Math.max(peak, active);
      try {
        await new Promise((resolve) => setTimeout(resolve, 2));
        return await range(...args);
      } finally { active--; }
    };
    return q;
  } };
  assert.equal((await stage(db, f.variants)).staged, 200);
  assert.ok(peak > 1 && peak <= 4, "bounded read pool");
});

test("a partial cost failure can be retried without duplicate private rows", async () => {
  const f = fixture(120), base = database(f.tables);
  let fail = true;
  const db = { from(table) {
    const q = base.from(table), upsert = q.upsert.bind(q);
    q.upsert = async (...args) => {
      if (table === "forpromotional_atomic_cost_shadow" && fail) {
        fail = false;
        return { error:{ message:"temporary failure" } };
      }
      return await upsert(...args);
    };
    return q;
  } };
  await assert.rejects(stage(db, f.variants), /shadow cost write: temporary failure/);
  assert.equal(f.tables.forpromotional_atomic_variant_shadow.length, 120);
  assert.equal(f.tables.forpromotional_atomic_cost_shadow.length, 0);
  assert.equal((await stage(db, f.variants)).staged, 120);
  assert.equal(f.tables.forpromotional_atomic_variant_shadow.length, 120);
  assert.equal(f.tables.forpromotional_atomic_cost_shadow.length, 120);
});
