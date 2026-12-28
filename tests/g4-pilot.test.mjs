import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { planG4PriceScales } from "../supabase/functions/_shared/g4-price-scales.ts";

const source = readFileSync(new URL("../supabase/functions/sync-g4-products/index.ts", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "");
const js = stripTypeScriptTypes(source, { mode: "strip" });
const rawId = "9b4db37c-f907-47b0-bef2-0019343a1ec6";
const offerId = "1283f3c6-e3bb-4b2e-9572-beb33593face";
const sku = "4f0-tra-ama";
const color = "ama";

function setup(options = {}) {
  const writes = [];
  let handler;
  const raw = { id: rawId, productos_b2b_id: null, subcategoria: null, ...options.raw };
  const offer = { id: offerId, ...options.offer };
  const result = (data) => ({ data, error: null });
  const supabase = {
    rpc(name, args) {
      writes.push({ table: name, operation: "rpc", value: args });
      if (options.rpcError) return Promise.resolve({ data: null, error: { message: "fallo simulado" } });
      return Promise.resolve(result(args.p_escalas.length));
    },
    from(table) {
      let operation = "read";
      const chain = {
        select() { return this; },
        eq() { return this; },
        is() { return this; },
        maybeSingle() {
          if (table === "proveedores") return Promise.resolve(result({ id: "provider", code: "g4_mx", activo: true }));
          if (table === "provider_raw_products") return Promise.resolve(result(raw));
          if (table === "producto_proveedor_ofertas") return Promise.resolve(result(offer));
          throw Error("Unexpected read " + table);
        },
        insert(value) { operation = "insert"; writes.push({ table, operation, value }); return this; },
        upsert(value) { operation = "upsert"; writes.push({ table, operation, value }); return this; },
        delete() { operation = "delete"; writes.push({ table, operation }); return this; },
        update(value) { operation = "update"; writes.push({ table, operation, value }); return this; },
        single() {
          if (table === "provider_import_batches") return Promise.resolve(result({ id: "batch" }));
          if (table === "provider_raw_products") return Promise.resolve(result({ id: rawId }));
          if (table === "producto_proveedor_ofertas") return Promise.resolve(result({ id: offerId }));
          throw Error("Unexpected single " + table + " " + operation);
        },
        then(resolve, reject) { return Promise.resolve(result(null)).then(resolve, reject); },
      };
      return chain;
    },
  };
  const env = {
    G4_USER: "test", G4_KEY: "test", G4_WSDL_URL: "https://example.invalid/soap?wsdl",
    PROVIDERS_TEST_KEY: "test", SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "test",
  };
  const xml = '<getProductResult><productos><producto codigo_producto="' + (options.sku ?? sku) +
    '" codigo_color="' + (options.color ?? color) +
    '" nombre_producto="4F Multifuncion" nombre_color="Amarillo" activo="1"><precios><escala rango="1" precio="11.16"/></precios></producto></productos></getProductResult>';
  runInNewContext(js, {
    Deno: { env: { get: (key) => env[key] }, serve: (fn) => { handler = fn; } },
    createClient: () => supabase, planG4PriceScales, Request, Response, URL, URLSearchParams,
    AbortController, TextDecoder, Uint8Array, atob, setTimeout, clearTimeout,
    fetch: async () => new Response(xml), console: { log() {}, error() {} },
  });
  return { writes, handler };
}
function params(overrides = {}) {
  return new URLSearchParams({
    mode: "pilot", limit: "1", offset: "0", sync_stock: "false", test_key: "test",
    expected_sku: sku, expected_color: color, expected_raw_id: rawId, expected_offer_id: offerId,
    ...overrides,
  });
}
async function call(env, query) {
  const response = await env.handler(new Request("https://example.invalid/?" + query));
  return { status: response.status, body: await response.json() };
}

test("pilot writes only the matching existing offer and its scales", async () => {
  const env = setup();
  const { status, body } = await call(env, params());
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.items_upserted, 1);
  assert.equal(body.items_failed, 0);
  assert.equal(body.next_offset, null);
  assert.equal(body.stock_attempted, 0);
  assert.deepEqual(env.writes.map(({ table, operation }) => table + ":" + operation), [
    "provider_import_batches:insert", "provider_raw_products:update",
    "producto_proveedor_ofertas:update", "replace_g4_product_price_scales_v1:rpc",
    "provider_import_batches:update",
  ]);
  assert.equal(env.writes[0].value.items_received, 1);
});
test("identity and existing-link mismatches stop before writes", async () => {
  for (const options of [
    { sku: "other" }, { color: "otro" }, { raw: { id: offerId } },
    { raw: { productos_b2b_id: "existing" } }, { raw: { subcategoria: "existing" } },
    { offer: { id: rawId } },
  ]) {
    const env = setup(options);
    assert.equal((await call(env, params())).status, 409);
    assert.equal(env.writes.length, 0);
  }
});
test("invalid or ambiguous parameters stop before writes", async () => {
  for (const override of [
    { limit: "2" }, { offset: "-1" }, { offset: "1.5" }, { sync_stock: "true" },
    { expected_raw_id: "" }, { expected_offer_id: "invalid" }, { expected_sku: "" }, { mode: "full" },
  ]) {
    const env = setup();
    assert.equal((await call(env, params(override))).status, 400);
    assert.equal(env.writes.length, 0);
  }
  const env = setup();
  const duplicate = params();
  duplicate.append("mode", "full");
  assert.equal((await call(env, duplicate)).status, 400);
  assert.equal(env.writes.length, 0);
});
test("dry run remains read only", async () => {
  const env = setup();
  const { status, body } = await call(env, new URLSearchParams({ mode: "dry_run", limit: "1", offset: "0", test_key: "test" }));
  assert.equal(status, 200);
  assert.equal(body.items_in_block, 1);
  assert.equal(env.writes.length, 0);
});

test("RPC failures mark the pilot as failed without a client-side delete", async () => {
  const env = setup({ rpcError: true });
  const { status, body } = await call(env, params());
  assert.equal(status, 500);
  assert.equal(body.ok, false);
  assert.equal(body.items_failed, 1);
  assert.equal(env.writes.some(({ operation }) => operation === "delete"), false);
  assert.equal(env.writes.filter(({ operation }) => operation === "rpc").length, 1);
});
