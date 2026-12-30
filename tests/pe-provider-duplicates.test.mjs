import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { planProviderDuplicates } from "../supabase/functions/_shared/provider-duplicate-plan.ts";
import { planG4PriceScales } from "../supabase/functions/_shared/g4-price-scales.ts";
import { reconcileForPromotionalItems } from "../supabase/functions/_shared/forpromotional-reconciliation.ts";

test("same identity and cost is kept once, distinct variants stay separate", () => {
  const a = { key: "A|azul|1", identity: "A|azul|1", cost: "10", stock: "5" };
  const b = { key: "A|rojo|1", identity: "A|rojo|1", cost: "10", stock: "5" };
  assert.deepEqual(planProviderDuplicates([a, a, b, a], x => x).map(x => x.state),
    ["keep", "duplicate", "keep", "duplicate"]);
});
test("conflicting prices, identity, stock and missing cost require review", () => {
  const a = { key: "A", identity: "A", cost: "10", stock: "5" };
  for (const [b, reason] of [
    [{ ...a, cost: "11" }, "cost_conflict"],
    [{ ...a, identity: "B" }, "identity_conflict"],
    [{ ...a, stock: "6" }, "stock_conflict"],
    [{ ...a, cost: null }, "missing_cost"],
  ]) {
    assert.deepEqual(planProviderDuplicates([a, b], x => x),
      [{ state: "review", reason }, { state: "review", reason }]);
  }
});
test("G4 keeps one equal tier and rejects contradictory tiers", () => {
  const a = { min_qty: 1, precio: 10 };
  assert.deepEqual(planG4PriceScales([a, a, { min_qty: 100, precio: 8 }]),
    { status: "ready", tiers: [{ min_qty: 1, unit_cost: 10 }, { min_qty: 100, unit_cost: 8 }] });
  assert.equal(planG4PriceScales([a, { min_qty: 1, precio: 11 }]).reason, "conflicting_prices");
});
const fp = (extra = {}) => ({
  id_articulo: "A", id_artd: "1", modelo: "M", color: "AZUL", talla: "",
  precio: 12, precio_desc: 9, opc_promo: "N", opc_unico: "N", inventario: 20, ...extra,
});
test("existing ForPromotional v2 reconciles equal records and flags conflicting costs", () => {
  const r = reconcileForPromotionalItems([fp(), fp(), fp({ color: "ROJO" })]);
  assert.equal(r.uniqueVariants, 2);
  assert.equal(r.duplicateRecords, 1);
  assert.ok(r.variants.every(x => !x.conflictFields.length));
  assert.ok(reconcileForPromotionalItems([fp(), fp({ precio_desc: 8 })]).variants[0]
    .conflictFields.includes("unit_cost"));
});

// Exercise the real handlers with an in-memory database and supplier responses.
// The remote import is replaced locally. No network or real credentials are used.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith("https://esm.sh/@supabase/supabase-js@")) {
    const code = "export const createClient = (...args) => globalThis.__mockClient(...args);";
    return { url: "data:text/javascript," + encodeURIComponent(code), shortCircuit: true };
  }
  return next(specifier, context);
}});
let handler;
const handlers = new Map();
globalThis.Deno = {
  env: { get: () => "unit-test" },
  serve: fn => { handler = fn; },
};
function database() {
  const writes = [];
  class Query {
    constructor(table) { this.table = table; this.action = "read"; this.payload = null; }
    select() { return this; } eq() { return this; } in() { return this; }
    gte() { return this; } limit() { return this; }
    insert(x) { this.action = "insert"; this.payload = x; return this; }
    update(x) { this.action = "update"; this.payload = x; return this; }
    upsert(x) { this.action = "upsert"; this.payload = x; return this; }
    result() {
      if (this.table === "information_schema.columns") return { data: null, error: { message: "fallback" } };
      if (this.action !== "read") {
        writes.push({ table: this.table, action: this.action, payload: this.payload });
        if (this.table === "provider_import_batches") return { data: { id: "batch" }, error: null };
        if (this.table === "provider_raw_products") return { data: { id: "raw:" + this.payload.provider_sku }, error: null };
        if (this.table === "producto_proveedor_ofertas") return { data: { id: "offer:" + this.payload.variant_sku + ":" + this.payload.color_code }, error: null };
        return { data: null, error: null };
      }
      if (this.table === "proveedores") return { data: { id: "provider", code: "test" }, error: null };
      return { data: [], error: null };
    }
    single() { return Promise.resolve(this.result()); }
    maybeSingle() { return Promise.resolve(this.result()); }
    then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); }
  }
  return { writes, from: table => new Query(table), rpc: async (name, args) => {
    writes.push({ table: "rpc:" + name, action: "rpc", payload: args });
    return { data: args.p_escalas?.length ?? null, error: null };
  }};
}
function cdoPayload(pages, page, limit) {
  const value = pages[page];
  if (!value || value.meta || !Array.isArray(value.data)) return value;
  const count = Object.values(pages).reduce((n, row) => n + (Array.isArray(row?.data) ? row.data.length : 0), 0);
  const total = Math.ceil(count / limit);
  return { products: value.data, meta: { pagination: {
    current_page: page, prev_page: page === 1 ? null : page - 1,
    next_page: page < total ? page + 1 : null, total_pages: total, total_count: count,
  } } };
}
async function run(name, body, query = "mode=full") {
  const db = database();
  globalThis.__mockClient = () => db;
  globalThis.fetch = async url => {
    if (name !== "cdo") return new Response(body, { status: 200 });
    const u = new URL(url), page = Number(u.searchParams.get("page_number"));
    return new Response(JSON.stringify(cdoPayload({ 1: JSON.parse(body) }, page, Number(u.searchParams.get("page_size")))),
      { status: 200 });
  };
  if (!handlers.has(name)) {
    await import("../supabase/functions/sync-" + name + "-products/index.ts");
    handlers.set(name, handler);
  }
  let preflight;
  let request = new Request("https://local.test/?" + query + "&test_key=unit-test");
  if (name === "cdo" && new URL(request.url).searchParams.get("mode") === "full") {
    const scan = new URL(request.url);
    scan.searchParams.set("mode", "preflight");
    scan.searchParams.set("page", "1");
    scan.searchParams.delete("offer_offset");
    scan.searchParams.delete("offer_limit");
    let checkpoint = null;
    for (let page = 1; page <= 10; page++) {
      scan.searchParams.set("page", String(page));
      const checked = await handlers.get(name)(new Request(scan, {
        method: "POST", body: JSON.stringify({ checkpoint }), headers: { "content-type": "application/json" },
      }));
      preflight = await checked.json();
      if (preflight.complete || !preflight.checkpoint) break;
      checkpoint = preflight.checkpoint;
    }
    request = new Request(request.url, { method: "POST",
      body: JSON.stringify({ snapshot: preflight.snapshot ?? null }),
      headers: { "content-type": "application/json" } });
  }
  const res = await handlers.get(name)(request);
  return { status: res.status, body: await res.json(), writes: db.writes, preflight };
}
const writesTo = (writes, table) => writes.filter(x => x.table === table && x.action !== "read");
test("CDO handler skips repeated offers across offsets and preserves source offsets", async () => {
  const p = { code: "P", variants: [{ sku: "V", color_code: "AZ", color: "Azul", net_price: 10, stock_available: 8 }] };
  const body = JSON.stringify({ data: [p, p] });
  const first = await run("cdo", body, "mode=full&limit=10&offer_limit=1&offer_offset=0");
  const second = await run("cdo", body, "mode=full&limit=10&offer_limit=1&offer_offset=1");
  assert.equal(first.body.items_upserted, 1, JSON.stringify(first.body));
  assert.equal(first.body.next_offer_offset, 1);
  assert.equal(second.body.duplicate_records_skipped, 1, JSON.stringify(second.body));
  assert.equal(writesTo(first.writes, "producto_proveedor_ofertas").length, 1);
  assert.equal(writesTo(second.writes, "producto_proveedor_ofertas").length, 0);
});
test("CDO handler holds conflicting duplicate prices without writing offers", async () => {
  const p = { code: "P", variants: [{ sku: "V", color_code: "AZ", color: "Azul", net_price: 10, stock_available: 8 }] };
  const q = { ...p, variants: [{ ...p.variants[0], net_price: 11 }] };
  const r = await run("cdo", JSON.stringify({ data: [p, q] }), "mode=full&limit=10");
  assert.equal(r.preflight.review_groups, 1);
  assert.equal(r.preflight.can_apply, false);
  assert.equal(r.status, 409);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});
test("ForPromotional handler reconciles the full response before source offsets", async () => {
  const body = JSON.stringify([fp(), fp(), fp({ color: "ROJO" })]);
  const first = await run("forpromotional", body, "mode=full&limit=1&offset=0");
  const second = await run("forpromotional", body, "mode=full&limit=1&offset=1");
  assert.equal(first.body.items_upserted, 1, JSON.stringify(first.body));
  assert.equal(first.body.next_offset, 1);
  assert.equal(second.body.duplicate_records_skipped, 1, JSON.stringify(second.body));
  assert.equal(writesTo(second.writes, "producto_proveedor_ofertas").length, 0);
});
test("ForPromotional handler holds conflicting duplicate costs", async () => {
  const r = await run("forpromotional", JSON.stringify([fp(), fp({ precio_desc: 8 })]));
  assert.equal(r.body.duplicate_groups_review, 1, JSON.stringify(r.body));
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});
function g4xml(products) {
  const xml = "<productos>" + products.map(([sku, color, cost]) =>
    '<producto codigo_producto="' + sku + '" codigo_color="' + color + '">' +
    '<precios><escala rango="1" precio="' + cost + '"/><escala rango="1" precio="' + cost + '"/></precios>' +
    '</producto>').join("") + "</productos>";
  return "<getProductResult>" + Buffer.from(xml).toString("base64") + "</getProductResult>";
}
test("G4 handler consolidates identical records and retains different colors", async () => {
  const r = await run("g4", g4xml([["P", "AZ", 10], ["P", "AZ", 10], ["P", "RO", 10]]));
  assert.equal(r.body.items_upserted, 2, JSON.stringify(r.body));
  assert.equal(r.body.duplicate_records_skipped, 1);
  assert.equal(writesTo(r.writes, "rpc:replace_g4_product_price_scales_v1").length, 2);
});
test("G4 handler blocks conflicting duplicate ladders", async () => {
  const r = await run("g4", g4xml([["P", "AZ", 10], ["P", "AZ", 11]]));
  assert.equal(r.body.duplicate_records_review, 2, JSON.stringify(r.body));
  assert.equal(r.body.items_upserted, 0);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});

test("CDO holds same-price duplicates with conflicting stock", async () => {
  const a = { code: "P", variants: [{ sku: "V", color_code: "AZ", color: "Azul", net_price: 10, stock_available: 8 }] };
  const b = structuredClone(a); b.variants[0].stock_available = 9;
  const r = await run("cdo", JSON.stringify({ data: [a, b] }), "mode=full&limit=10");
  assert.equal(r.preflight.review_groups, 1);
  assert.equal(r.status, 409);
  assert.equal(writesTo(r.writes, "producto_proveedor_stock").length, 0);
});
test("ForPromotional does not merge distinct raw identities that normalize to one key", async () => {
  const r = await run("forpromotional", JSON.stringify([fp({ id_artd: "A B" }), fp({ id_artd: "A_B" })]));
  assert.equal(r.body.duplicate_groups_review, 1, JSON.stringify(r.body));
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});
test("G4 pilot refuses a conflicting duplicate before opening a write batch", async () => {
  const q = "mode=pilot&limit=1&offset=0&sync_stock=false&expected_sku=P&expected_color=AZ" +
    "&expected_raw_id=11111111-1111-1111-1111-111111111111" +
    "&expected_offer_id=22222222-2222-2222-2222-222222222222";
  const r = await run("g4", g4xml([["P", "AZ", 10], ["P", "AZ", 11]]), q);
  assert.equal(r.status, 409);
  assert.equal(r.writes.length, 0);
});
test("dry runs perform no writes", async () => {
  const a = { code: "P", variants: [{ sku: "V", color_code: "AZ", net_price: 10, stock_available: 8 }] };
  for (const [name, body] of [
    ["cdo", JSON.stringify({ data: [a, a] })],
    ["forpromotional", JSON.stringify([fp(), fp()])],
    ["g4", g4xml([["P", "AZ", 10], ["P", "AZ", 10]])],
  ]) {
    const r = await run(name, body, "mode=dry_run&limit=10");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.writes.length, 0, name);
  }
});

function cdoProduct(sku, cost = 10, stock = 8) {
  return { code: sku, variants: [{ sku: sku + "-AZ", color_code: "AZ", color: "Azul",
    net_price: cost, stock_available: stock }] };
}
async function cdoCall(pages, query, payload = {}, method = "POST") {
  if (!handlers.has("cdo")) await run("cdo", '{"data":[]}', "mode=dry_run");
  const db = database(), requests = [];
  globalThis.__mockClient = () => db;
  globalThis.fetch = async url => {
    const page = Number(new URL(url).searchParams.get("page_number"));
    requests.push(page);
    if (!(page in pages)) throw new Error("unexpected page");
    return new Response(JSON.stringify(cdoPayload(pages, page, Number(new URL(url).searchParams.get("page_size")))),
      { status: 200 });
  };
  const options = method === "POST" ? {
    method, body: JSON.stringify(payload), headers: { "content-type": "application/json" },
  } : { method };
  const params = new URLSearchParams(query);
  params.set("test_key", "unit-test");
  if (!params.has("limit")) params.set("limit", "2");
  const res = await handlers.get("cdo")(new Request(
    "https://local.test/?" + params.toString(), options));
  return { status: res.status, body: await res.json(), writes: db.writes, requests };
}
async function cdoScan(pages) {
  let checkpoint = null;
  const steps = [];
  for (let page = 1; page <= 10; page++) {
    const r = await cdoCall(pages, "mode=preflight&page=" + page, { checkpoint });
    steps.push(r);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.writes.length, 0);
    if (r.body.complete) return { ...r.body, steps };
    checkpoint = r.body.checkpoint;
  }
  throw new Error("scan did not finish");
}
const paged = () => ({
  1: { data: [cdoProduct("A"), cdoProduct("B")] },
  2: { data: [cdoProduct("A"), cdoProduct("C")] },
  3: { data: [] },
});
test("CDO preflight deduplicates across source pages before writes", async () => {
  const pages = paged(), scan = await cdoScan(pages);
  assert.equal(scan.can_apply, true);
  assert.equal(scan.steps.length, 2);
  assert.equal(scan.offer_records, 4);
  const a = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  const b = await cdoCall(pages, "mode=full&page=2", { snapshot: scan.snapshot });
  assert.equal(a.body.items_upserted, 2, JSON.stringify(a.body));
  assert.equal(b.body.items_upserted, 1, JSON.stringify(b.body));
  assert.equal(b.body.duplicate_records_skipped, 1);
  assert.equal(writesTo(a.writes, "producto_proveedor_ofertas").length
    + writesTo(b.writes, "producto_proveedor_ofertas").length, 3);
});
test("CDO compares equal net prices across product and variant fields", async () => {
  const pages = paged();
  delete pages[2].data[0].variants[0].net_price;
  pages[2].data[0].net_price = 10;
  const scan = await cdoScan(pages);
  assert.equal(scan.can_apply, true);
  const r = await cdoCall(pages, "mode=full&page=2", { snapshot: scan.snapshot });
  assert.equal(r.body.duplicate_records_skipped, 1);
  assert.equal(r.body.items_upserted, 1);
});
test("CDO does not equate list and net prices with the same amount", async () => {
  const pages = paged();
  delete pages[2].data[0].variants[0].net_price;
  pages[2].data[0].list_price = 10;
  const scan = await cdoScan(pages);
  assert.equal(scan.can_apply, false);
  assert.equal(scan.review_groups, 1);
});
test("CDO conflicting costs on different pages prevent a snapshot and all writes", async () => {
  const pages = paged(); pages[2].data[0] = cdoProduct("A", 11);
  const scan = await cdoScan(pages);
  assert.equal(scan.review_groups, 1);
  assert.deepEqual(scan.review_sample, [{ first_page: 1, first_offer_offset: 0,
    other_page: 2, other_offer_offset: 0, reason: "conflicting_record" }]);
  assert.equal(scan.can_apply, false);
  assert.equal(scan.snapshot, null);
  const r = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  assert.equal(r.status, 409);
  assert.deepEqual(r.requests, []);
  assert.deepEqual(r.writes, []);
});
test("CDO conflicting stock on different pages is held without summing", async () => {
  const pages = paged(); pages[2].data[0] = cdoProduct("A", 10, 9);
  const scan = await cdoScan(pages);
  assert.equal(scan.review_groups, 1);
  assert.equal(scan.snapshot, null);
});
test("CDO rechecks each page before any writes to that page", async () => {
  const pages = paged(), scan = await cdoScan(pages);
  pages[2].data[1].variants[0].net_price = 99;
  const r = await cdoCall(pages, "mode=full&page=2", { snapshot: scan.snapshot });
  assert.equal(r.status, 409);
  assert.equal(r.body.stage, "snapshot");
  assert.deepEqual(r.writes, []);
});
test("CDO rejects reordered pages and changes to non-price source fields", async () => {
  const pages = paged(), scan = await cdoScan(pages);
  pages[1].data.reverse();
  let r = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  assert.equal(r.status, 409); assert.deepEqual(r.writes, []);
  pages[1].data.reverse(); pages[1].data[0].name = "changed";
  r = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  assert.equal(r.status, 409); assert.deepEqual(r.writes, []);
});
test("CDO rejects forged, missing and incompatible snapshots before fetching", async () => {
  const pages = paged(), scan = await cdoScan(pages);
  const forged = (scan.snapshot[0] === "A" ? "B" : "A") + scan.snapshot.slice(1);
  for (const [query, payload] of [
    ["mode=full&page=1", {}],
    ["mode=full&page=1", { snapshot: forged }],
    ["mode=full&page=1&env=test", { snapshot: scan.snapshot }],
    ["mode=full&page=1&limit=3", { snapshot: scan.snapshot }],
    ["mode=full&page=4", { snapshot: scan.snapshot }],
  ]) {
    const r = await cdoCall(pages, query, payload);
    assert.equal(r.status, 409, query);
    assert.deepEqual(r.requests, []); assert.deepEqual(r.writes, []);
  }
  const get = await cdoCall(pages, "mode=full", {}, "GET");
  assert.equal(get.status, 405);
});
test("CDO preflight cannot skip pages or reuse a checkpoint with another scope", async () => {
  const pages = paged();
  const first = await cdoCall(pages, "mode=preflight&page=1");
  assert.equal(first.body.complete, false);
  for (const query of ["mode=preflight&page=3", "mode=preflight&page=2&env=test",
    "mode=preflight&page=2&limit=3"]) {
    const r = await cdoCall(pages, query, { checkpoint: first.body.checkpoint });
    assert.equal(r.status, 409, query);
    assert.deepEqual(r.requests, []); assert.deepEqual(r.writes, []);
  }
  const skipped = await cdoCall(pages, "mode=preflight&page=2");
  assert.equal(skipped.status, 409);
});
test("CDO preflight rejects malformed, oversized or unidentifiable pages", async () => {
  for (const page of [{ unexpected: true }, { data: [null] },
    { data: [{ name: "no sku" }] }, { data: [cdoProduct("A"), cdoProduct("B"), cdoProduct("C")] }]) {
    const r = await cdoCall({ 1: page }, "mode=preflight&page=1");
    assert.ok([409, 502].includes(r.status), JSON.stringify(r.body));
    assert.deepEqual(r.writes, []);
  }
});
test("CDO uses next_page metadata for exact page multiples", async () => {
  const first = await cdoCall(paged(), "mode=preflight&page=1");
  const second = await cdoCall(paged(), "mode=preflight&page=2", { checkpoint: first.body.checkpoint });
  assert.equal(second.body.complete, true); assert.equal(second.body.can_apply, true);
  assert.equal(second.body.total_pages, 2); assert.equal(second.body.total_products, 4);
});
test("CDO empty catalog cannot be applied", async () => {
  const scan = await cdoScan({ 1: { data: [] } });
  assert.equal(scan.can_apply, false); assert.equal(scan.snapshot, null);
});

test("CDO incomplete checkpoints cannot authorize writes", async () => {
  const pages = paged();
  const first = await cdoCall(pages, "mode=preflight&page=1");
  const r = await cdoCall(pages, "mode=full&page=1", { snapshot: first.body.checkpoint });
  assert.equal(r.status, 409);
  assert.deepEqual(r.requests, []); assert.deepEqual(r.writes, []);
});
test("CDO snapshot keys are server-bound and tokens omit raw SKU and prices", async () => {
  const { createCdoSnapshotCodec } = await import("../supabase/functions/_shared/cdo-snapshot.ts");
  const codec = await createCdoSnapshotCodec("test-secret-one");
  const other = await createCdoSnapshotCodec("test-secret-two");
  const d = { key: "PRIVATE-SKU", identity: "PRIVATE-SKU", cost: "123.45", stock: "10" };
  const state = await codec.advance(codec.start("mx", 2), 1, [{ sku: "PRIVATE-SKU" }], [d],
    { current_page: 1, prev_page: null, next_page: null, total_pages: 1, total_count: 1 });
  const token = await codec.seal(state);
  const payload = Buffer.from(token.split(".")[0], "base64url").toString("utf8");
  assert.ok(!payload.includes("PRIVATE-SKU") && !payload.includes("123.45"));
  await assert.rejects(() => other.open(token));
  assert.equal((await codec.open(token)).records, 1);
});
test("CDO excludes unpriced occurrences and retains a valid occurrence of the same identity", async () => {
  const pages = paged();
  delete pages[2].data[0].variants[0].net_price;
  const scan = await cdoScan(pages);
  assert.equal(scan.can_apply, true); assert.equal(scan.review_groups, 0);
  const second = await cdoCall(pages, "mode=full&page=2", { snapshot: scan.snapshot });
  assert.equal(second.body.missing_price_skipped, 1);
  assert.equal(second.body.items_upserted, 1);
  assert.equal(writesTo(second.writes, "producto_proveedor_ofertas").length, 1);
  pages[2].data[0].variants[0].net_price = 10;
  const nextScan = await cdoScan(pages);
  assert.equal(nextScan.offer_records, 4);
  const repeated = await cdoCall(pages, "mode=full&page=2", { snapshot: nextScan.snapshot });
  assert.equal(repeated.body.duplicate_records_skipped, 1);
});

test("CDO bounded provider reader rejects oversized or invalid UTF-8 responses", async () => {
  const { readCdoProviderText } = await import("../supabase/functions/_shared/cdo-snapshot.ts");
  assert.equal(await readCdoProviderText(new Response('{"data":[]}')), '{"data":[]}');
  await assert.rejects(() => readCdoProviderText(new Response(new Uint8Array([0xff]))));
  await assert.rejects(() => readCdoProviderText(new Response("x", {
    headers: { "content-length": String(4 * 1024 * 1024 + 1) },
  })));
  await assert.rejects(() => readCdoProviderText(new Response("x".repeat(4 * 1024 * 1024 + 1))));
});
test("CDO preflight rejects excessive offers per page", async () => {
  const { createCdoSnapshotCodec } = await import("../supabase/functions/_shared/cdo-snapshot.ts");
  const codec = await createCdoSnapshotCodec("test-secret");
  const descriptors = Array.from({ length: 5001 }, () => ({ key: "a", identity: "a", cost: "1" }));
  await assert.rejects(() => codec.advance(codec.start("mx", 2), 1, [{}], descriptors,
    { current_page: 1, prev_page: null, next_page: null, total_pages: 1, total_count: 1 }));
});

test("CDO follows metadata through a short final page", async () => {
  const pages = { 1: { data: [cdoProduct("A"), cdoProduct("B")] }, 2: { data: [cdoProduct("C")] } };
  const scan = await cdoScan(pages);
  assert.equal(scan.steps.length, 2); assert.equal(scan.can_apply, true);
  const first = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  const second = await cdoCall(pages, "mode=full&page=2", { snapshot: scan.snapshot });
  const terminal = await cdoCall(pages, "mode=full&page=3", { snapshot: scan.snapshot });
  assert.equal(first.body.has_more_pages, true); assert.equal(first.body.next_page, 2);
  assert.equal(second.body.has_more_pages, false); assert.equal(second.body.next_page, null);
  assert.equal(terminal.status, 409); assert.deepEqual(terminal.requests, []);
});
test("CDO rejects a snapshot request body over the limit without parsing it", async () => {
  const { readCdoSnapshotBody } = await import("../supabase/functions/_shared/cdo-snapshot.ts");
  await assert.rejects(() => readCdoSnapshotBody(new Request("https://local.test/", {
    method: "POST", body: "x".repeat(2_001_025),
  })));
});

function withPagination(products, current, count, size = 2, override = {}) {
  const total = Math.ceil(count / size);
  return { products, meta: { pagination: {
    current_page: current, prev_page: current === 1 ? null : current - 1,
    next_page: current < total ? current + 1 : null, total_pages: total, total_count: count, ...override,
  } } };
}
test("CDO rejects missing or contradictory pagination metadata", async () => {
  for (const payload of [
    { products: [cdoProduct("A")] },
    withPagination([cdoProduct("A")], 1, 4),
    withPagination([cdoProduct("A"), cdoProduct("B")], 1, 4, 2, { next_page: null }),
    withPagination([cdoProduct("A"), cdoProduct("B")], 1, 4, 2, { current_page: 2 }),
  ]) {
    const r = await cdoCall({ 1: payload }, "mode=preflight&page=1");
    assert.equal(r.status, 502); assert.deepEqual(r.writes, []);
  }
});
test("CDO rejects changing total counts between preflight pages", async () => {
  const pages = {
    1: withPagination([cdoProduct("A"), cdoProduct("B")], 1, 4),
    2: withPagination([cdoProduct("C")], 2, 3),
  };
  const first = await cdoCall(pages, "mode=preflight&page=1");
  const second = await cdoCall(pages, "mode=preflight&page=2", { checkpoint: first.body.checkpoint });
  assert.equal(second.status, 409); assert.deepEqual(second.writes, []);
});
test("CDO rejects changed pagination even when the product page is unchanged", async () => {
  const pages = paged(), scan = await cdoScan(pages);
  pages[1] = withPagination(pages[1].data, 1, 3);
  const r = await cdoCall(pages, "mode=full&page=1", { snapshot: scan.snapshot });
  assert.equal(r.status, 409); assert.deepEqual(r.writes, []);
});
test("CDO guarded modes reject sizes above the documented maximum", async () => {
  const r = await cdoCall(paged(), "mode=preflight&page=1&limit=101");
  assert.equal(r.status, 400); assert.deepEqual(r.requests, []); assert.deepEqual(r.writes, []);
});

test("G4 skips unpriced occurrences before writes and accepts a later priced occurrence", async () => {
  const xml = "<productos>" +
    '<producto codigo_producto="P" codigo_color="AZ"></producto>' +
    '<producto codigo_producto="P" codigo_color="AZ"><precios><escala rango="1" precio="10"/></precios></producto>' +
    "</productos>";
  const r = await run("g4", "<getProductResult>" + Buffer.from(xml).toString("base64") + "</getProductResult>");
  assert.equal(r.body.missing_price_skipped, 1, JSON.stringify(r.body));
  assert.equal(r.body.items_upserted, 1);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 1);
  assert.equal(writesTo(r.writes, "provider_raw_products").length, 1);
});
test("G4 pilot rejects missing scales before any write", async () => {
  const xml = '<productos><producto codigo_producto="P" codigo_color="AZ"></producto></productos>';
  const q = "mode=pilot&limit=1&offset=0&sync_stock=false&expected_sku=P&expected_color=AZ" +
    "&expected_raw_id=11111111-1111-1111-1111-111111111111&expected_offer_id=22222222-2222-2222-2222-222222222222";
  const r = await run("g4", "<getProductResult>" + Buffer.from(xml).toString("base64") + "</getProductResult>", q);
  assert.equal(r.status, 409); assert.equal(r.writes.length, 0);
});
test("ForPromotional skips a missing discount even when a list price exists", async () => {
  const r = await run("forpromotional", JSON.stringify([fp({ precio_desc: null }), fp()]));
  assert.equal(r.body.missing_price_skipped, 1, JSON.stringify(r.body));
  assert.equal(r.body.items_upserted, 1);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 1);
  assert.equal(writesTo(r.writes, "producto_precio_escalas")[0].payload.unit_cost, 9);
});
test("ForPromotional holds contradictory commercial flags without writing an offer", async () => {
  const r = await run("forpromotional", JSON.stringify([fp({ opc_promo: "S", opc_unico: "S" })]));
  assert.equal(r.body.price_records_review, 1);
  assert.equal(r.body.items_failed, 1);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});

test("CDO with no usable costs cannot authorize an apply", async () => {
  const product = cdoProduct("A"); delete product.variants[0].net_price;
  const scan = await cdoScan({ 1: { data: [product] } });
  assert.equal(scan.can_apply, false); assert.equal(scan.snapshot, null); assert.equal(scan.offer_records, 0);
});
test("G4 invalid scales are held before any product or offer write", async () => {
  const r = await run("g4", g4xml([["P", "AZ", 0]]));
  assert.equal(r.body.escalas_manual_review, 1); assert.equal(r.body.items_failed, 1);
  assert.equal(writesTo(r.writes, "provider_raw_products").length, 0);
  assert.equal(writesTo(r.writes, "producto_proveedor_ofertas").length, 0);
});
