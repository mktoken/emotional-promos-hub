import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import {
  initialCdoProgress, acceptCdoScan, nextCdoProgress, validateCdoApplyResponse,
  createCdoProgressStore, assertCdoCursor, isCdoScanWaiting, restartRejectedCdoScan,
} from "../supabase/functions/_shared/cdo-refresh-progress.ts";

const initial = { page: 1, offer: 0, cycle: 0 };
const scan = (page, complete) => ({
  ok: true, mode: "preflight", page, complete, can_apply: complete,
  next_page: complete ? null : page + 1,
  checkpoint: complete ? null : "signed-page-" + page,
  snapshot: complete ? "signed-final" : null,
});
const applied = (page, offer, total, morePages) => ({
  ok: true, mode: "full", provider: "cdo_mx", env: "mx", status: "ok",
  page, limit: 100, offer_offset_applied: offer, offer_limit_applied: 500,
  total_offers_detected: total, items_processed: Math.min(500, total - offer),
  items_upserted: 1, items_failed: 0, duplicate_records_review: 0,
  has_more_offers: offer + 500 < total, next_offer_offset: offer + 500 < total ? offer + 500 : null,
  has_more_pages: morePages, next_page: morePages ? page + 1 : null, batch_id: "batch-test",
});
function database() {
  const state = { checkpoint: null, cursor: null, cursors: [], writes: [], missingTable: false, failCursor: false };
  class Query {
    constructor(table) { this.table = table; this.action = "read"; this.filters = {}; }
    select() { return this; }
    eq(k, v) { this.filters[k] = v; return this; }
    in() { return this; }
    insert(v) { this.action = "insert"; this.value = v; return this; }
    update(v) { this.action = "update"; this.value = v; return this; }
    upsert(v) { this.action = "upsert"; this.value = v; return this; }
    result() {
      const { table: t, action: a, value: v, filters: f } = this;
      if (t === "cdo_refresh_checkpoints") {
        if (state.missingTable) return { data: null, error: { message: "missing" } };
        if (a === "read") return { data: state.checkpoint, error: null };
        if (a === "insert" && state.checkpoint) return { data: null, error: { message: "conflict" } };
        if (a === "update" && state.checkpoint?.revision !== f.revision) return { data: null, error: null };
        state.checkpoint = { ...v };
        state.writes.push({ t, a, v });
        return { data: { revision: v.revision }, error: null };
      }
      if (t === "stock_refresh_cursors") {
        if (a === "read") return { data: state.cursors.length ? state.cursors : state.cursor ? [state.cursor] : [], error: null };
        if (state.failCursor) return { data: null, error: { message: "injected" } };
        state.cursor = v[0]; state.cursors = v; state.writes.push({ t, a, v }); return { data: null, error: null };
      }
      if (a !== "read") {
        state.writes.push({ t, a, v });
        return { data: t === "stock_refresh_runs" && a === "insert" ? { id: v.id } : null, error: null };
      }
      return { data: [], error: null };
    }
    single() { return Promise.resolve(this.result()); }
    maybeSingle() { return Promise.resolve(this.result()); }
    then(ok, fail) { return Promise.resolve(this.result()).then(ok, fail); }
  }
  return { state, from: t => new Query(t), rpc: async () => ({ data: true, error: null }) };
}

test("CDO scan requires ordered signed continuations and blocks conflicts", () => {
  let p = initialCdoProgress(initial);
  assert.throws(() => initialCdoProgress({ ...initial, page: 2 }));
  assert.throws(() => acceptCdoScan(p, scan(2, false)));
  assert.throws(() => acceptCdoScan(p, { ...scan(1, true), can_apply: false }));
  p = acceptCdoScan(p, scan(1, false));
  assert.equal(p.scanPage, 2); assert.equal(p.checkpoint, "signed-page-1");
  p = acceptCdoScan(p, scan(2, true));
  assert.equal(p.phase, "apply"); assert.equal(p.snapshot, "signed-final");
  assert.equal(nextCdoProgress(p, { page: 1, offer: 0, cycle: 1 }, true).phase, "scan");
  assert.throws(() => assertCdoCursor({ ...p, pending: true }, initial));
});
test("rejected read-only scans reset safely and retain bounded noncommercial evidence", () => {
  const p = acceptCdoScan(initialCdoProgress(initial), scan(1, false));
  const rejected = { ...scan(2, true), can_apply: false, checkpoint: null, snapshot: null,
    next_page: null, review_groups: 1, offer_records: 3, review_sample: [
      { first_page: 1, first_offer_offset: 0, other_page: 2, other_offer_offset: 2,
        reason: "conflicting_record", private_cost: 123 },
      { first_page: 1, first_offer_offset: -1, other_page: 2, other_offer_offset: 2, reason: "missing_cost" }
    ] };
  const r = restartRejectedCdoScan(p, rejected, 1000);
  assert.equal(r.progress.scanPage, 1);
  assert.equal(r.progress.checkpoint, null);
  assert.equal(r.progress.retryAfter, 3601000);
  assert.equal(isCdoScanWaiting(r.progress, 3600999), true);
  assert.equal(isCdoScanWaiting(r.progress, 3601000), false);
  assert.equal(r.evidence.review_sample.length, 1);
  assert.ok(!JSON.stringify(r.evidence).includes("private_cost"));
  for (const bad of [{ pending: true }, { phase: "apply" }, { cursor: { ...initial, page: 2 } }]) {
    assert.throws(() => restartRejectedCdoScan({ ...p, ...bad }, rejected, 1000));
  }
  for (const bad of [{ ok: false }, { page: 1 }, { review_groups: -1 },
    { review_groups: 0 }, { snapshot: "unexpected" }, { next_page: 3 }]) {
    assert.throws(() => restartRejectedCdoScan(p, { ...rejected, ...bad }, 1000));
  }
});
test("CDO write responses require complete consistent pagination", () => {
  validateCdoApplyResponse(applied(1, 0, 501, true), initial);
  validateCdoApplyResponse(applied(1, 500, 501, true), { ...initial, offer: 500 });
  for (const patch of [{ ok: undefined }, { has_more_pages: undefined }, { next_offer_offset: 7 },
    { duplicate_records_review: 1 }, { items_processed: 1 }, { limit: 200 }]) {
    assert.throws(() => validateCdoApplyResponse({ ...applied(1, 0, 501, true), ...patch }, initial));
  }
});
test("checkpoint is encrypted, bound to revision and protected by compare-and-swap", async () => {
  const db = database(), store = await createCdoProgressStore(db, "test-secret");
  const first = await store.load(initial);
  const next = acceptCdoScan(first.progress, scan(1, false));
  const saved = await store.save(first, next);
  assert.equal(saved.revision, 2);
  assert.ok(!db.state.checkpoint.ciphertext.includes("signed-page"));
  await assert.rejects(store.save(first, next));
  assert.equal((await store.load(initial)).progress.checkpoint, "signed-page-1");
  const wrongKey = await createCdoProgressStore(db, "different-secret");
  await assert.rejects(wrongKey.load(initial));
  db.state.checkpoint.revision++;
  await assert.rejects(store.load(initial));
});
test("pending checkpoint blocks automatic retry after an uncertain write", async () => {
  const db = database(), store = await createCdoProgressStore(db, "test-secret");
  const first = await store.load(initial);
  await store.save(first, { ...first.progress, pending: true });
  await assert.rejects(store.load(initial));
});

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith("https://esm.sh/@supabase/supabase-js@")) {
    return { url: "data:text/javascript," + encodeURIComponent(
      "export const createClient = (...args) => globalThis.__refreshDb;"), shortCircuit: true };
  }
  if (specifier.endsWith("/catalog-stock-status.ts")) {
    return { url: "data:text/javascript," + encodeURIComponent(
      "export async function recomputeProductStockStatus() { return { products: [], affected_offer_ids: [], affected_product_ids: [], recomputed_product_ids: [], failed_product_ids: [], errors: [] }; }"), shortCircuit: true };
  }
  return next(specifier, context);
}});
let handler;
globalThis.Deno = { env: { get: name => name === "SUPABASE_URL" ? "https://unit.test" : "unit-test" }, serve: fn => { handler = fn; } };
await import("../supabase/functions/refresh-provider-stock/index.ts");
async function tick(db, options = {}) {
  globalThis.__refreshDb = db;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: u, method: init.method, body });
    const page = Number(u.searchParams.get("page")), mode = u.searchParams.get("mode");
    let result;
    if (mode === "preflight") {
      assert.equal(init.method, "POST");
      assert.equal(body.checkpoint, page === 1 ? null : "signed-page-1");
      result = scan(page, page === 2);
      if (options.rejectScanAt === page) result = { ...result, can_apply: false,
        checkpoint: null, snapshot: null, next_page: null, offer_records: 4, review_groups: 1,
        review_sample: [{ first_page: 1, first_offer_offset: 0, other_page: 2, other_offer_offset: 1,
          reason: "conflicting_record", private_cost: 123 }, { reason: "invalid", secret: "sensitive" }] };
    } else if (mode === "full") {
      assert.equal(init.method, "POST"); assert.equal(body.snapshot, "signed-final");
      assert.ok(db.state.checkpoint);
      if (options.failWrite || options.failWriteAt === calls.filter(c => c.url.searchParams.get("mode") === "full").length) return Response.json({ ok: false }, { status: 409 });
      const offset = Number(u.searchParams.get("offer_offset"));
      result = applied(page, offset, page === 1 ? 501 : 1, page === 1);
    } else if (mode === "dry_run") {
      assert.equal(init.method, "GET");
      result = { ok: true, mode: "dry_run", items_processed: 1, has_more_pages: false,
        has_more_offers: false, next_page: null, next_offer_offset: null };
    } else throw new Error("unexpected request");
    return Response.json(result);
  };
  const response = await handler(new Request("https://local.test/?mode=full&provider=cdo&max_batches=" + (options.maxBatches ?? 1) + "&test_key=unit-test" + (options.query ?? "")));
  return { status: response.status, body: await response.json(), calls };
}
test("refresh resumes scan, applies signed pages and rolls over only after saving cursor", async () => {
  const db = database();
  for (const [mode, page, offset] of [
    ["preflight", 1, null], ["preflight", 2, null], ["full", 1, 0], ["full", 1, 500], ["full", 2, 0],
  ]) {
    const r = await tick(db);
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    assert.equal(r.calls.length, 1);
    const call = r.calls[0];
    assert.equal(call.url.searchParams.get("mode"), mode);
    assert.equal(Number(call.url.searchParams.get("page")), page);
    assert.equal(call.url.searchParams.get("limit"), "100");
    if (offset !== null) assert.equal(Number(call.url.searchParams.get("offer_offset")), offset);
    assert.ok(!JSON.stringify(r.body).includes("signed-"));
  }
  assert.equal(db.state.cursor.next_page, 1);
  assert.equal(db.state.cursor.next_offer_offset, 0);
  assert.equal(db.state.cursor.cycle_count, 1);
  const store = await createCdoProgressStore(db, "unit-test");
  assert.equal((await store.load({ page: 1, offer: 0, cycle: 1 })).progress.phase, "scan");
  assert.ok(!JSON.stringify(db.state.writes.filter(w => w.t === "stock_refresh_run_items")).includes("signed-"));
});
test("rejected scan waits without calling supplier, then starts again at page one", async () => {
  const db = database();
  await tick(db);
  const rejected = await tick(db, { rejectScanAt: 2 });
  assert.equal(rejected.body.ok, false);
  assert.equal(rejected.calls.length, 1);
  const store = await createCdoProgressStore(db, "unit-test");
  const saved = await store.load(initial);
  assert.equal(saved.progress.scanPage, 1);
  assert.equal(saved.progress.checkpoint, null);
  assert.ok(isCdoScanWaiting(saved.progress));
  const evidence = db.state.writes.filter(w => w.t === "stock_refresh_run_items").at(-1).v;
  assert.equal(evidence.status, "failed");
  assert.ok(!JSON.stringify(evidence).includes("private_cost"));
  assert.ok(!JSON.stringify(evidence).includes("sensitive"));
  const waiting = await tick(db);
  assert.equal(waiting.calls.length, 0);
  assert.equal(waiting.body.ok, false);
  await store.save(saved, { ...saved.progress, retryAfter: Date.now() - 1 });
  const resumed = await tick(db);
  assert.equal(resumed.calls[0].url.searchParams.get("page"), "1");
  assert.equal(resumed.calls[0].body.checkpoint, null);
  assert.equal((await tick(db)).body.ok, true);
});
test("failed full invocation leaves a blocking checkpoint and does not retry", async () => {
  const db = database();
  await tick(db); await tick(db);
  const failed = await tick(db, { failWrite: true });
  assert.equal(failed.body.ok, false);
  const retry = await tick(db);
  assert.equal(retry.body.ok, false); assert.equal(retry.calls.length, 0);
});
test("cursor persistence failure leaves checkpoint pending", async () => {
  const db = database();
  await tick(db); await tick(db);
  db.state.failCursor = true;
  assert.equal((await tick(db)).body.ok, false);
  db.state.failCursor = false;
  const retry = await tick(db);
  assert.equal(retry.body.ok, false); assert.equal(retry.calls.length, 0);
});
test("missing table, legacy mid-cycle cursor and overrides fail before provider calls", async () => {
  const missing = database(); missing.state.missingTable = true;
  const a = await tick(missing); assert.equal(a.body.ok, false); assert.equal(a.calls.length, 0);
  const legacy = database(); legacy.state.cursor = { provider: "cdo_mx", next_page: 2,
    next_offer_offset: 0, next_offset: 0, cycle_count: 0, last_completed_cycle_at: null };
  const b = await tick(legacy); assert.equal(b.body.ok, false); assert.equal(b.calls.length, 0);
  const c = await tick(database(), { query: "&page=2" }); assert.equal(c.status, 400); assert.equal(c.calls.length, 0);
});

test("several CDO writes in one tick share the snapshot and finalize once", async () => {
  const db = database();
  await tick(db); await tick(db);
  const r = await tick(db, { maxBatches: 3 });
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.equal(r.calls.length, 3);
  assert.equal(db.state.cursor.cycle_count, 1);
  const store = await createCdoProgressStore(db, "unit-test");
  assert.equal((await store.load({ ...initial, cycle: 1 })).progress.phase, "scan");
});
test("failure after a successful write blocks subsequent automatic writes", async () => {
  const db = database();
  await tick(db); await tick(db);
  const r = await tick(db, { maxBatches: 3, failWriteAt: 2 });
  assert.equal(r.body.ok, false);
  assert.equal(r.calls.length, 2);
  const retry = await tick(db);
  assert.equal(retry.body.ok, false); assert.equal(retry.calls.length, 0);
});
test("all-provider full ticks rotate by last run and do not starve other suppliers", async () => {
  const db = database(), seen = [];
  globalThis.__refreshDb = db;
  globalThis.fetch = async url => {
    const u = new URL(url), path = u.pathname.split("/").at(-1);
    seen.push(path);
    if (path === "sync-cdo-products") return Response.json(scan(1, false));
    return Response.json({ ok: true, mode: "full", items_processed: 1, items_upserted: 1,
      items_failed: 0, stock_failed: 0, has_more: false, next_offset: null, batch_id: "test" });
  };
  for (let i = 0; i < 3; i++) {
    const response = await handler(new Request("https://local.test/?mode=full&provider=all&max_batches=1&test_key=unit-test"));
    const body = await response.json(); assert.equal(body.ok, true, JSON.stringify(body));
  }
  assert.deepEqual(seen, ["sync-cdo-products", "sync-forpromotional-products", "sync-g4-products"]);
});

test("regular dry-run does not use or write a CDO checkpoint or cursor", async () => {
  const db = database(); globalThis.__refreshDb = db;
  let called = false;
  globalThis.fetch = async (url, init) => {
    called = true; assert.equal(new URL(url).searchParams.get("mode"), "dry_run");
    assert.equal(init.method, "GET");
    return Response.json({ ok: true, mode: "dry_run", items_processed: 1,
      has_more_pages: false, has_more_offers: false, next_page: null, next_offer_offset: null });
  };
  const res = await handler(new Request("https://local.test/?mode=dry_run&provider=cdo&test_key=unit-test"));
  assert.equal((await res.json()).ok, true); assert.equal(called, true);
  assert.equal(db.state.checkpoint, null); assert.equal(db.state.cursor, null);
});
