// Node 24, synthetic data only. No network or database connections.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import {
  parseForPromotionalSourcePage,
  loadForPromotionalSourcePage,
} from "../functions/_shared/forpromotional-source-page.ts";
import { buildForPromotionalVariantSku } from "../functions/_shared/forpromotional-reconciliation.ts";

const mockClient = "data:text/javascript," + encodeURIComponent(
  "export const createClient = (...args) => globalThis.__fakeCreateClient(...args);"
);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "https://esm.sh/@supabase/supabase-js@2.45.0") {
      return { url: mockClient, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const handlers = [];
globalThis.Deno = {
  env: { get: (name) => ({
    FORPROMOTIONAL_API_TOKEN: "synthetic-token",
    PROVIDERS_TEST_KEY: "synthetic-test",
    STOCK_REFRESH_CRON_KEY: "synthetic-write",
    SUPABASE_URL: "https://local.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-role",
    SUPABASE_ANON_KEY: "synthetic-anon",
  })[name] ?? "" },
  serve: (handler) => handlers.push(handler),
};
await import("../../../functions/sync-forpromotional-products-v2/index.ts");
const sync = handlers[0];
await import("../../../functions/run-forpromotional-atomic-cycle-v1/index.ts");
const runCycle = handlers[1];

const item = (sku, color = "NEGRO") => ({
  id_articulo: sku, id_artd: sku + "-" + color, modelo: "MODEL",
  color, talla: "", precio: 100, precio_desc: 75,
  opc_promo: "N", opc_unico: "N", inventario: 42,
});
const fingerprint = "a".repeat(64);

function setup(records = [item("A"), item("B"), item("C"), item("C")]) {
  const state = {
    records, calls: 0, claims: 0, claim: null, capture: null,
    complete: false, writes: new Map(), rpc: [], invalidCandidate: false,
    fetchDelay: null, failCapture: false, cycleSucceeded: false,
    publishable: false, baseLookups: [], costs: [],
  };
  function result(table, filters, single) {
    if (table === "information_schema.columns") return { data: null, error: { message: "not exposed" } };
    if (table === "forpromotional_atomic_cycle_state") return {
      data: { automatic_enabled: true, status: "idle" }, error: null,
    };
    if (table === "proveedores") return { data: { id: "provider", code: "forpromotional" }, error: null };
    if (table === "forpromotional_atomic_candidates") return {
      data: { id: "candidate", status: "building", provider_id: state.invalidCandidate ? "other" : "provider",
        base_generation_id: "base", api_complete: state.complete }, error: null,
    };
    if (state.publishable) {
      const filter = (key) => filters.find(([name]) => name === key)?.[1];
      if (table === "provider_raw_products") return { data: [{ id: "raw", provider_sku: filter("provider_sku") }], error: null };
      if (table === "producto_proveedor_ofertas") return { data: [{ id: "offer", activo: true,
        variant_sku: filter("variant_sku"), color_nombre: "NEGRO", modelo: "MODEL", talla: "" }], error: null };
      if (table === "producto_precio_escalas") return { data: [{ id: "scale", min_qty: 1, max_qty: null }], error: null };
      if (table === "producto_proveedor_stock") return { data: [{ id: "stock" }], error: null };
      if (table === "producto_b2b_oferta_map") return { data: [{ producto_b2b_id: "product" }], error: null };
      if (table === "catalog_price_cache_v2_shadow") {
        state.baseLookups.push(filter("generation_id"));
        return { data: [{ product_id: "product" }], error: null };
      }
    }
    if (table === "provider_raw_products" && filters.length) return { data: [], error: null };
    return { data: single ? null : [], error: null };
  }
  function query(table) {
    const filters = [];
    const q = {
      select() { return q; }, in() { return q; },
      eq(k, v) { filters.push([k, v]); return q; },
      limit() { return Promise.resolve(result(table, filters, false)); },
      maybeSingle() { return Promise.resolve(result(table, filters, true)); },
      upsert(row) {
        if (table === "forpromotional_atomic_variant_shadow") state.writes.set(row.variant_key, row);
        if (table === "forpromotional_atomic_cost_shadow") state.costs.push(row);
        return Promise.resolve({ error: null });
      },
      then(resolve, reject) { return Promise.resolve(result(table, filters, false)).then(resolve, reject); },
    };
    return q;
  }
  const rpc = async (name, args) => {
    state.rpc.push(name);
    const ok = (data) => ({ data, error: null });
    if (name === "pe_forpromotional_cycle_begin_daily_v1") {
      return ok(state.cycleSucceeded
        ? { ok: true, skipped: true, reason: "daily_cycle_already_completed" }
        : { ok: true, run_id: "run", candidate_id: "candidate", status: "running" });
    }
    if (name === "pe_forpromotional_cycle_certify_v1") return ok({ ok: true });
    if (name === "pe_forpromotional_cycle_activate_v1") return ok({ ok: true, candidate_id: "candidate" });
    if (name === "pe_forpromotional_cycle_finish_v1") {
      assert.equal(args.p_status, "succeeded");
      state.cycleSucceeded = true;
      return ok({ ok: true, run_id: "run", status: "succeeded" });
    }
    if (name === "pe_forpromotional_claim_source_v1") {
      if (state.claim || state.capture) return ok({ acquired: false });
      state.claims++; state.claim = "claim-1";
      return ok({ acquired: true, claim_id: state.claim });
    }
    if (name === "pe_forpromotional_capture_source_v1") {
      if (state.failCapture) return { data: null, error: { message: "capture failed" } };
      assert.equal(args.p_claim_id, state.claim);
      state.capture = { fingerprint: args.p_fingerprint, manifest: args.p_manifest, records: args.p_records };
      return ok({ ok: true });
    }
    if (name === "pe_forpromotional_read_source_v1") {
      if (!state.capture) return ok({ found: false });
      const { p_offset: offset, p_limit: limit } = args;
      const { manifest, records, fingerprint } = state.capture;
      const page = manifest.slice(offset, offset + limit);
      const keys = new Set(page.map((m) => m.variant_key));
      const raw = state.complete ? [] : records.filter((r) => keys.has(buildForPromotionalVariantSku(r)));
      return ok({
        found: true, fingerprint_version: 3, source_fingerprint: fingerprint,
        record_count: records.length, unique_count: manifest.length,
        duplicate_count: records.length - manifest.length, page_variant_count: page.length,
        complete: state.complete, records: raw,
      });
    }
    if (name === "pe_forpromotional_bind_snapshot_v3") {
      assert.equal(args.p_manifest, null);
      return ok({ complete: state.complete });
    }
    if (name === "pe_forpromotional_complete_source_v1") {
      state.complete = true;
      return ok({ complete: true });
    }
    throw new Error("Unexpected RPC " + name);
  };
  globalThis.__fakeCreateClient = () => ({ from: query, rpc });
  globalThis.fetch = async (url) => {
    assert.equal(url, "https://api-external-clients.4promotional.net/api/products");
    state.calls++;
    if (state.fetchDelay) await state.fetchDelay;
    return new Response(JSON.stringify({ products: state.records }), { status: 200 });
  };
  return state;
}
async function request(offset = 0, mode = "shadow_write", limit = 2) {
  const params = new URLSearchParams({ mode, candidate_id: "candidate", offset: String(offset),
    limit: String(limit), test_key: "synthetic-test" });
  const res = await sync(new Request("https://local.invalid/sync?" + params, {
    headers: { "x-stock-refresh-key": "synthetic-write" },
  }));
  return { status: res.status, body: await res.json() };
}

test("all pages and retries reuse one captured source, preserving duplicates", async () => {
  const state = setup();
  const first = await request();
  assert.equal(first.status, 200);
  assert.equal(first.body.has_more, true);
  assert.equal(first.body.next_offset, 2);
  assert.equal(first.body.total_received, 4);
  assert.equal(first.body.unique_variants, 3);
  assert.equal(first.body.duplicate_records, 1);
  // Change the upstream fixture after capture. The next page must use the original.
  state.records = [item("CHANGED")];
  const retry = await request();
  assert.equal(retry.body.source_fingerprint, first.body.source_fingerprint);
  const last = await request(2);
  assert.equal(last.status, 200);
  assert.equal(last.body.has_more, false);
  assert.equal(state.writes.size, 3);
  assert.equal(state.calls, 1);
  assert.equal(state.claims, 1);
  assert.equal(state.complete, true);
  const completedRetry = await request(2);
  assert.equal(completedRetry.body.already_complete, true);
  assert.equal(state.calls, 1);
});

test("a later page cannot fetch a missing snapshot", async () => {
  const state = setup();
  assert.equal((await request(2)).status, 500);
  assert.equal(state.calls, 0);
  assert.equal(state.claims, 0);
});

test("wrong candidate never fetches", async () => {
  const state = setup(); state.invalidCandidate = true;
  assert.equal((await request()).status, 409);
  assert.equal(state.calls, 0);
});

test("invalid source fails before capture", async () => {
  const state = setup([item("A"), { id_articulo: "BAD", precio_desc: 0 }]);
  assert.equal((await request()).status, 500);
  assert.equal(state.calls, 1);
  assert.equal(state.capture, null);
  // An uncertain claim is not reused to call the provider a second time.
  assert.equal((await request()).status, 500);
  assert.equal(state.calls, 1);
});

test("failed capture does not trigger another provider call for the same candidate", async () => {
  const state = setup(); state.failCapture = true;
  assert.equal((await request()).status, 500);
  state.failCapture = false;
  assert.equal((await request()).status, 500);
  assert.equal(state.calls, 1);
  assert.equal(state.writes.size, 0);
});

test("concurrent first requests make at most one upstream call", async () => {
  const state = setup();
  let release;
  state.fetchDelay = new Promise((resolve) => { release = resolve; });
  const first = request();
  // Wait until the first request has claimed and entered the fake provider.
  for (let i = 0; i < 100 && state.calls === 0; i++) await new Promise((r) => setTimeout(r, 1));
  assert.equal(state.calls, 1);
  const second = await request();
  assert.equal(second.status, 500);
  release();
  assert.equal((await first).status, 200);
  assert.equal(state.calls, 1);
});

test("dry run remains read-only and does not claim a source", async () => {
  const state = setup();
  const response = await request(0, "dry_run");
  assert.equal(response.status, 200);
  assert.equal(response.body.items_upserted, 0);
  assert.equal(state.calls, 1);
  assert.equal(state.rpc.length, 0);
  assert.equal(state.writes.size, 0);
});

test("malformed metadata and incomplete pages are rejected", () => {
  const page = { found: true, fingerprint_version: 3, source_fingerprint: fingerprint,
    record_count: 3, unique_count: 2, duplicate_count: 1, page_variant_count: 2,
    complete: false, records: [{}, {}, {}] };
  assert.equal(parseForPromotionalSourcePage(page, 0, 2).recordCount, 3);
  for (const patch of [
    { source_fingerprint: "bad" }, { fingerprint_version: 2 },
    { record_count: 2 }, { page_variant_count: 1 }, { records: [] },
    { complete: true }, { unique_count: -1 },
  ]) assert.throws(() => parseForPromotionalSourcePage({ ...page, ...patch }, 0, 2));
  assert.throws(() => parseForPromotionalSourcePage(page, 2, 2));
});

test("read failures never fall back to the provider", async () => {
  let calls = 0;
  await assert.rejects(loadForPromotionalSourcePage({
    offset: 0, limit: 1, read: async () => { throw new Error("db unavailable"); },
    claim: async () => "claim", fetchSource: async () => { calls++; },
    capture: async () => {},
  }), /db unavailable/);
  assert.equal(calls, 0);
});


test("the orchestrator completes paginated work once and skips after daily success", async () => {
  const state = setup();
  const providerFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://local.invalid/functions/v1/sync-forpromotional-products-v2?")) {
      return sync(new Request(url, options));
    }
    return providerFetch(url);
  };
  const invoke = async () => {
    const response = await runCycle(new Request("https://local.invalid/run?page_size=2", {
      headers: { "x-stock-refresh-key": "synthetic-write" },
    }));
    return { status: response.status, body: await response.json() };
  };
  const first = await invoke();
  assert.equal(first.status, 200);
  assert.equal(first.body.status, "succeeded");
  assert.equal(first.body.pages.length, 2);
  assert.equal(state.calls, 1);
  const second = await invoke();
  assert.equal(second.body.skipped, true);
  assert.equal(second.body.reason, "daily_cycle_already_completed");
  assert.equal(state.calls, 1);
});

test("publishable offers use the candidate base generation", async () => {
  const state = setup([item("A")]);
  state.publishable = true;
  const response = await request();
  assert.equal(response.status, 200);
  assert.deepEqual(state.baseLookups, ["base"]);
  assert.equal(state.costs.length, 1);
  assert.equal(state.costs[0].unit_cost, 75);
  assert.equal(state.costs[0].stock_qty, 42);
});


test("the automatic cycle defaults to the locally validated page size", async () => {
  const state = setup();
  const providerFetch = globalThis.fetch;
  const limits = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://local.invalid/functions/v1/sync-forpromotional-products-v2?")) {
      limits.push(new URL(url).searchParams.get("limit"));
      return sync(new Request(url, options));
    }
    return providerFetch(url);
  };
  const response = await runCycle(new Request("https://local.invalid/run", {
    headers: { "x-stock-refresh-key": "synthetic-write" },
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "succeeded");
  assert.deepEqual(limits, ["200"]);
  assert.equal(state.calls, 1);
});


test("the automatic cycle caps explicit page sizes at the validated maximum", async () => {
  for (const requested of [200, 201, 5000]) {
    const state = setup();
    const providerFetch = globalThis.fetch;
    const limits = [];
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith("https://local.invalid/functions/v1/sync-forpromotional-products-v2?")) {
        limits.push(new URL(url).searchParams.get("limit"));
        return sync(new Request(url, options));
      }
      return providerFetch(url);
    };
    const response = await runCycle(new Request("https://local.invalid/run?page_size=" + requested, {
      headers: { "x-stock-refresh-key": "synthetic-write" },
    }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "succeeded");
    assert.deepEqual(limits, ["200"]);
    assert.equal(state.calls, 1);
  }
});


test("the automatic cycle stops before exceeding the nested-call budget", async () => {
  const state = setup(Array.from({ length: 31 }, (_, i) => item("SKU" + i)));
  const providerFetch = globalThis.fetch;
  let nestedCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://local.invalid/functions/v1/sync-forpromotional-products-v2?")) {
      nestedCalls++;
      return sync(new Request(url, options));
    }
    return providerFetch(url);
  };
  const response = await runCycle(new Request("https://local.invalid/run?page_size=1", {
    headers: { "x-stock-refresh-key": "synthetic-write" },
  }));
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.match(body.error_message, /Edge nested call budget exceeded/);
  assert.equal(nestedCalls, 30);
  assert.equal(state.calls, 1);
  assert.equal(state.rpc.includes("pe_forpromotional_cycle_certify_v1"), false);
});
