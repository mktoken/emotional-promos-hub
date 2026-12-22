// Disposable local PostgreSQL integration test. Requires Node 22+, the project's
// postgres and @supabase/supabase-js dependencies and local PostgreSQL binaries.
// Usage: PE_TEST_PG_BIN=/path/to/bin node --experimental-strip-types <this-file>
// Optional PE_TEST_POSTGRES_MODULE and PE_TEST_SUPABASE_MODULE point to installed ESM entries.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stageForPromotionalShadowPage } from "../../../functions/_shared/forpromotional-shadow-batch.ts";
import { reconcileForPromotionalItems, buildForPromotionalSnapshot } from "../../../functions/_shared/forpromotional-reconciliation.ts";
import { captureForPromotionalInBatches } from "../../../functions/_shared/forpromotional-source-batches.ts";
import { parseForPromotionalSourcePage } from "../../../functions/_shared/forpromotional-source-page.ts";

const bin = process.env.PE_TEST_PG_BIN;
if (!bin) throw new Error("Set PE_TEST_PG_BIN to a local PostgreSQL bin directory");
const postgres = (await import(process.env.PE_TEST_POSTGRES_MODULE ?? "postgres")).default;
const { createClient } = await import(process.env.PE_TEST_SUPABASE_MODULE ?? "@supabase/supabase-js");
const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, ".."), repo = resolve(here, "../../../..");
const n = Number(process.env.PE_TEST_VARIANTS ?? "4083");
const delayMs = Number(process.env.PE_TEST_HTTP_DELAY_MS ?? "0");
assert.ok(Number.isSafeInteger(delayMs) && delayMs >= 0 && delayMs <= 2000);
const delay = () => delayMs ? new Promise((r) => setTimeout(r, delayMs)) : Promise.resolve();
assert.ok(Number.isSafeInteger(n) && n >= 2 && n <= 10000);
const root = await mkdtemp(join(tmpdir(), "pe-shadow-pg-"));
const data = join(root, "data");
const port = await new Promise((accept, reject) => {
  const server = createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close((error) => error ? reject(error) : accept(port));
  });
});
let started = false, sql, adminSql;
const report = { runtime: "Node + Supabase JS + real PostgreSQL, simulated PostgREST HTTP",
  conditions: { synthetic: true, statement_timeout_ms: 15000, page_size: 200, variants: n, simulated_http_delay_ms:delayMs },
  requests: { reads: 0, writes: 0 }, pages: [] };
const text = (p) => readFile(p, "utf8");
const exec = (name, args) => execFileSync(join(bin, name), args, { stdio: "pipe", encoding: "utf8" });
const ident = (v) => {
  if (!/^[a-z][a-z0-9_]*$/.test(v)) throw new Error("invalid identifier");
  return '"' + v + '"';
};
const allowed = new Set(["provider_raw_products","producto_proveedor_ofertas","producto_precio_escalas",
  "producto_proveedor_stock","producto_b2b_oferta_map","catalog_price_cache_v2_shadow",
  "forpromotional_atomic_variant_shadow","forpromotional_atomic_cost_shadow","forpromotional_atomic_exceptions",
  "proveedores","forpromotional_atomic_candidates"]);
const writable = new Set(["forpromotional_atomic_variant_shadow","forpromotional_atomic_cost_shadow",
  "forpromotional_atomic_exceptions"]);
async function admin(s, args = []) { return await adminSql.unsafe(s, args); }
async function service(s, args = []) {
  return await sql.begin(async (tx) => {
    await tx.unsafe("SET LOCAL ROLE service_role");
    await tx.unsafe("SET LOCAL statement_timeout = '15s'");
    return await tx.unsafe(s, args);
  });
}
const rpcTypes = {
  p_candidate_id:"uuid", p_claim_id:"uuid", p_fingerprint:"text", p_record_count:"integer",
  p_manifest:"jsonb", p_offset:"integer", p_records:"jsonb", p_fingerprint_version:"integer",
  p_unique_count:"integer", p_duplicate_count:"integer", p_limit:"integer",
};
async function rpc(name, args, alreadyDelayed = false) {
  if (!alreadyDelayed) await delay();
  const entries = Object.entries(args);
  const parts = entries.map(([k], i) => ident(k) + " => $" + (i + 1) + "::" + (rpcTypes[k] === "jsonb" ? "text::jsonb" : rpcTypes[k]));
  const vals = entries.map(([, v]) => v !== null && typeof v === "object" ? JSON.stringify(v) : v);
  const rows = await service("SELECT public." + ident(name) + "(" + parts.join(",") + ") AS result", vals);
  return rows[0].result;
}
function dbAdapter() {
  return { from(table) {
    if (!allowed.has(table)) throw new Error("unexpected table");
    let columns = "*";
    const filters = [], orders = [];
    const q = {
      select(c) { columns = c; return q; },
      in(k, v) { filters.push([k, "any", v]); return q; },
      eq(k, v) { filters.push([k, "eq", v]); return q; },
      order(k) { orders.push(k); return q; },
      async range(start, end) {
        report.requests.reads++;
        const vals = [];
        const where = filters.map(([k, op, v]) => {
          vals.push(v);
          return ident(k) + (op === "any" ? " = ANY($" + vals.length + ")" : " = $" + vals.length);
        }).join(" AND ");
        const fields = columns.split(",").map((c) => ident(c.trim())).join(",");
        const order = orders.length ? " ORDER BY " + orders.map(ident).join(",") : "";
        const relation = "public." + ident(table);
        const predicate = where || "true";
        const sqlText = "SELECT json_build_object('count',(SELECT count(*)::int FROM " + relation +
          " WHERE " + predicate + "),'data',(SELECT coalesce(json_agg(x),'[]'::json) FROM (SELECT " + fields +
          " FROM " + relation + " WHERE " + predicate + order + " LIMIT " + (end-start+1) +
          " OFFSET " + start + ") x)) AS result";
        try { return { ...((await service(sqlText, vals))[0].result), error: null }; }
        catch (e) { return { error: { message: e.message } }; }
      },
      async upsert(rows, { onConflict }) {
        if (!writable.has(table)) throw new Error("write outside private staging");
        report.requests.writes++;
        const fields = Object.keys(rows[0]);
        assert.ok(rows.every((r) => Object.keys(r).join(",") === fields.join(",")));
        const cols = fields.map(ident).join(",");
        const update = fields.map((k) => ident(k) + "=EXCLUDED." + ident(k)).join(",");
        const stmt = "INSERT INTO public." + ident(table) + "(" + cols + ") SELECT " + cols +
          " FROM jsonb_populate_recordset(NULL::public." + ident(table) + ",$1::text::jsonb) ON CONFLICT (" +
          onConflict.split(",").map(ident).join(",") + ") DO UPDATE SET " + update;
        try { await service(stmt, [JSON.stringify(rows)]); return { error: null }; }
        catch (e) { return { error: { message: e.message } }; }
      },
    };
    return q;
  } };
}
// Exercise the actual Supabase JS query serializer. The HTTP adapter below
// translates only the read/upsert operations used by the staging helper.
function sdkDatabase() {
  const adapter = dbAdapter();
  const fetch = async (input, init = {}) => {
    await delay();
    const url = new URL(typeof input === "string" ? input : input.url ?? String(input));
    const table = url.pathname.split("/").at(-1);
    const headers = new Headers(init.headers);
    report.supabase_js = headers.get("x-client-info");
    if (url.pathname.includes("/rpc/")) {
      try {
        const result = await rpc(table, JSON.parse(init.body), true);
        return new Response(JSON.stringify(result), { status:200, headers:{"content-type":"application/json"} });
      } catch (error) {
        return new Response(JSON.stringify({ message:error.message, code:error.code ?? "P0001" }),
          { status:400, headers:{"content-type":"application/json"} });
      }
    }
    if (table === "information_schema.columns") {
      return new Response(JSON.stringify({ message:"schema not exposed", code:"PGRST106" }),
        { status:404, headers:{"content-type":"application/json"} });
    }
    const q = adapter.from(table);
    let result;
    if ((init.method ?? "GET") === "GET") {
      q.select(url.searchParams.get("select"));
      for (const [key, value] of url.searchParams) {
        if (["select","order","offset","limit"].includes(key)) continue;
        if (value.startsWith("in.(") && value.endsWith(")")) {
          const list = value.slice(4,-1).split(",");
          assert.ok(list.every((v) => /^[A-Za-z0-9_-]+$/.test(v)));
          q.in(key, list);
        } else if (value.startsWith("eq.")) q.eq(key, value.slice(3));
        else throw new Error("unsupported filter: " + key);
      }
      for (const order of (url.searchParams.get("order") ?? "").split(",")) {
        if (order) { assert.match(order, /\.asc$/); q.order(order.slice(0,-4)); }
      }
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 500);
      result = await q.range(offset, offset+limit-1);
      if (!result.error) {
        const span = result.data.length ? offset + "-" + (offset+result.data.length-1) : "*";
        return new Response(JSON.stringify(result.data), { status:200,
          headers: { "content-type":"application/json", "content-range":span + "/" + result.count } });
      }
    } else if (init.method === "POST") {
      assert.match(headers.get("prefer") ?? "", /resolution=merge-duplicates/);
      const body = JSON.parse(init.body);
      result = await q.upsert(Array.isArray(body) ? body : [body], { onConflict:url.searchParams.get("on_conflict") });
      if (!result.error) return new Response(null, { status:201 });
    } else throw new Error("unsupported HTTP method");
    return new Response(JSON.stringify(result.error), { status:400, headers:{"content-type":"application/json"} });
  };
  return { fetch, client:createClient("http://127.0.0.1:54321", "local-test", {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false }, global:{ fetch },
  }) };
}
try {
  exec("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "--no-locale", "-E", "UTF8"]);
  exec("pg_ctl", ["-D", data, "-l", join(root,"postgres.log"), "-o",
    "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p " + port, "-w", "start"]);
  started = true;
  const connection = { host: "127.0.0.1", port, username: "postgres", database: "postgres",
    prepare: false, onnotice: () => {} };
  adminSql = postgres({ ...connection, max: 1 });
  sql = postgres({ ...connection, max: 4 });
  report.postgres = (await admin("SHOW server_version"))[0].server_version;
  assert.equal((await admin("SHOW listen_addresses"))[0].listen_addresses, "127.0.0.1");
  await admin(await text(join(here, "fixtures/forpromotional-cycle-recovery.sql")));
  const legacy = await text(join(pkg, "03_install_policy_disabled.sql"));
  const start = legacy.indexOf("CREATE OR REPLACE FUNCTION public.forpromotional_curve_price_v1(");
  const end = legacy.indexOf("$function$;", start) + "$function$;".length;
  assert.ok(start >= 0 && end > start);
  await admin(legacy.slice(start, end));
  for (const file of ["10_install_atomic_staging.sql","10a_install_atomic_reconciliation.sql",
    "16_install_forpromotional_automatic_cycle.sql"]) await admin(await text(join(pkg, file)));
  for (const file of ["0011_forpromotional_certification_integrity_v3_apply.sql",
    "0012_forpromotional_daily_source_snapshot_apply.sql","0013_forpromotional_capture_hash_once.sql",
    "0014_forpromotional_capture_batches.sql"]) await admin(await text(join(repo, "drizzle/migrations", file)));
  await admin("GRANT SELECT ON public.proveedores,public.provider_raw_products,public.producto_proveedor_ofertas," +
    "public.producto_precio_escalas,public.producto_proveedor_stock,public.producto_b2b_oferta_map," +
    "public.catalog_price_cache_v2_shadow,public.forpromotional_atomic_cycle_state TO service_role;" +
    "GRANT SELECT,INSERT,UPDATE ON public.forpromotional_atomic_candidates,public.forpromotional_atomic_variant_shadow," +
    "public.forpromotional_atomic_cost_shadow,public.forpromotional_atomic_exceptions TO service_role;");
  await admin((await text(join(here, "fixtures/forpromotional-capture-integrated/seed.sql"))).replaceAll(":n", String(n)));
  const records = Array.from({ length: n }, (_, j) => {
    const i = j + 1, k = String(i).padStart(6, "0");
    return { id_articulo:"TEST"+k, id_artd:"D"+k, modelo:"MODELO "+k, color:"AZUL",
      talla:"", precio:100, precio_desc:75, opc_promo:"N", opc_unico:"N", inventario:42,
      ...Object.fromEntries(Array.from({length:12},(_, f) => ["campo_"+f,
        {valor:"sintetico-"+i+"-"+f, activo:true, numero:f+.25}])) };
  });
  records.push(...records.slice(0, Math.min(167,n)));
  const reconciled = reconcileForPromotionalItems(records);
  assert.equal(reconciled.invalidRecords, 0);
  const snapshot = await buildForPromotionalSnapshot(reconciled);
  const c = (await admin("SELECT public.pe_forpromotional_cycle_begin_v1('local-shadow-test','manual') AS result"))[0].result;
  const candidate = c.candidate_id, run = c.run_id;
  const useHandler = process.env.PE_TEST_EDGE_HANDLER === "1";
  if (!useHandler) {
    const claim = await rpc("pe_forpromotional_claim_source_v1", { p_candidate_id: candidate });
    assert.equal(claim.acquired, true);
    const source = { fingerprint:snapshot.fingerprint, records:reconciled.variants.flatMap((v) => v.sourceItems),
      manifest:snapshot.variants };
    const captureStart = performance.now();
    await captureForPromotionalInBatches(source, candidate, claim.claim_id, rpc);
    report.source_capture_ms = +(performance.now()-captureStart).toFixed(2);
  }
  const { client:db, fetch:restFetch } = sdkDatabase();
  let handler = null, legacyHandler = null;
  if (useHandler) {
    let providerCalls = 0;
    const sdk = process.env.PE_TEST_SUPABASE_MODULE ?? import.meta.resolve("@supabase/supabase-js");
    registerHooks({ resolve(specifier, context, next) {
      return specifier === "https://esm.sh/@supabase/supabase-js@2.45.0"
        ? { url:sdk, shortCircuit:true } : next(specifier, context);
    } });
    const env = { FORPROMOTIONAL_API_TOKEN:"local", PROVIDERS_TEST_KEY:"local",
      STOCK_REFRESH_CRON_KEY:"local", SUPABASE_URL:"http://127.0.0.1:54321",
      SUPABASE_SERVICE_ROLE_KEY:"local-test" };
    globalThis.Deno = { env:{ get:(k) => env[k] }, serve:(fn) => { handler=fn; } };
    globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.url ?? String(input));
      if (url.origin === "https://api-external-clients.4promotional.net") {
        providerCalls++;
        return new Response(JSON.stringify({ products:records }), { status:200,
          headers:{"content-type":"application/json"} });
      }
      if (url.origin !== "http://127.0.0.1:54321") throw new Error("unexpected network request");
      return await restFetch(input, init);
    };
    if (process.env.PE_TEST_LEGACY_COMPARE === "1") {
      assert.equal(delayMs, 0, "legacy comparison requires zero artificial latency");
      const legacy = execFileSync("git", ["-C",repo,"show",
        "453f3c56a8a29bc78f3d93338a0c5dbcbde7d40f:supabase/functions/sync-forpromotional-products-v2/index.ts"],
        { encoding:"utf8" }).replaceAll('"../_shared/',
          '"' + pathToFileURL(join(repo,"supabase/functions/_shared")).href + "/");
      const path = join(root,"legacy-handler.ts");
      await writeFile(path, legacy);
      await import(pathToFileURL(path).href);
      legacyHandler = handler;
      handler = null;
    }
    await import("../../../functions/sync-forpromotional-products-v2/index.ts");
    assert.equal(typeof handler, "function");
    report.edge_handler = "real sync handler under Node with Deno.serve shim";
    report.provider_calls = () => providerCalls;
  }
  const t0 = performance.now();
  for (let offset = 0; offset < n; offset += 200) {
    const t = performance.now();
    let variants;
    if (handler) {
      variants = reconciled.variants.slice(offset, offset+200);
    } else {
      const page = parseForPromotionalSourcePage(await rpc("pe_forpromotional_read_source_v1", {
        p_candidate_id:candidate, p_offset:offset, p_limit:200 }), offset, 200);
      variants = reconcileForPromotionalItems(page.records).variants;
      assert.equal(variants.length, page.pageVariantCount);
      const binding = await rpc("pe_forpromotional_bind_snapshot_v3", {
        p_candidate_id:candidate, p_fingerprint_version:3, p_fingerprint:snapshot.fingerprint,
        p_record_count:records.length,p_unique_count:n,p_duplicate_count:records.length-n,
        p_offset:offset,p_manifest:null });
      assert.notEqual(binding.complete, true);
    }
    const options = { db, variants, candidateId:candidate, providerId:(await admin(
      "SELECT md5('provider')::uuid AS id"))[0].id, baseGenerationId:(await admin(
      "SELECT md5('base')::uuid AS id"))[0].id, fingerprintVersion:3, fingerprint:snapshot.fingerprint };
    const result = handler ? await (async () => {
      const url = "http://local/sync?mode=shadow_write&candidate_id=" + candidate +
        "&limit=200&offset=" + offset + "&test_key=local";
      const response = await handler(new Request(url, { headers:{ "x-stock-refresh-key":"local" } }));
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body));
      assert.equal(body.ok, true);
      assert.equal(body.source_fingerprint, snapshot.fingerprint);
      assert.equal(body.items_processed, variants.length);
      assert.equal(body.has_more, offset + variants.length < n);
      return body;
    })() : await stageForPromotionalShadowPage(options);
    assert.equal(result.staged, variants.length);
    assert.equal(result.exceptions, 0);
    const elapsed = +(performance.now()-t).toFixed(2);
    report.pages.push({ offset, variants:variants.length, wall_ms:elapsed });
    console.error("page", offset, "ms", elapsed);
    if (offset === 0) {
      if (legacyHandler) {
        const legacyStart = performance.now();
        const url = "http://local/sync?mode=shadow_write&candidate_id=" + candidate +
          "&limit=200&offset=0&test_key=local";
        const response = await legacyHandler(new Request(url, { headers:{ "x-stock-refresh-key":"local" } }));
        const body = await response.json();
        assert.equal(response.status, 200, JSON.stringify(body));
        assert.equal(body.staged, variants.length);
        assert.equal(body.exceptions, 0);
        report.legacy_parity_ms = +(performance.now()-legacyStart).toFixed(2);
      }
      const retryStart = performance.now();
      const retries = await Promise.all([stageForPromotionalShadowPage(options), stageForPromotionalShadowPage(options)]);
      assert.ok(retries.every((r) => r.staged === variants.length));
      await assert.rejects(service("UPDATE public.forpromotional_atomic_variant_shadow SET unit_cost=unit_cost+1 " +
        "WHERE candidate_id=$1 AND variant_key=$2", [candidate, variants[0].variantKey]), /raw variant.*cost|retry differs/);
      report.concurrent_retry_check_ms = +(performance.now()-retryStart).toFixed(2);
    }
  }
  if (handler) {
    report.provider_calls = report.provider_calls();
    assert.equal(report.provider_calls, 1);
  }
  report.elapsed_staging_with_retries_ms = +(performance.now()-t0).toFixed(2);
  report.staging_page_sum_ms = +report.pages.reduce((a, p) => a+p.wall_ms, 0).toFixed(2);
  report.max_page_ms = Math.max(...report.pages.map((p) => p.wall_ms));
  const completeStart = performance.now();
  const complete = await rpc("pe_forpromotional_complete_source_v1", {
    p_candidate_id:candidate, p_fingerprint:snapshot.fingerprint });
  report.source_completion_ms = +(performance.now()-completeStart).toFixed(2);
  assert.equal(complete.complete, true);
  const certStart = performance.now();
  const cert = await service("SELECT public.pe_forpromotional_cycle_certify_v1($1::uuid) AS result", [candidate]);
  report.certification_wall_ms = +(performance.now()-certStart).toFixed(2);
  assert.equal(cert[0].result.candidate_id, candidate);
  assert.equal(cert[0].result.staged_rows, n);
  const final = (await admin("SELECT json_build_object(" +
    "'variants',(SELECT count(*) FROM public.forpromotional_atomic_variant_shadow WHERE candidate_id=$1)," +
    "'costs',(SELECT count(*) FROM public.forpromotional_atomic_cost_shadow WHERE candidate_id=$1)," +
    "'current_base',(SELECT generation_id=md5('base')::uuid FROM public.catalog_price_v2_releases WHERE is_current)," +
    "'automatic',(SELECT automatic_enabled FROM public.forpromotional_atomic_cycle_state WHERE provider_code='forpromotional')) AS result",
    [candidate]))[0].result;
  assert.equal(Number(final.variants), n); assert.equal(Number(final.costs), n);
  assert.equal(final.current_base, true); assert.equal(final.automatic, false);
  report.final = final; report.fingerprint = snapshot.fingerprint;
  report.checks = ["V3 snapshot and row guards","all variants and costs","concurrent identical retries",
    "tampered row rejected","private certification","public release unchanged","automatic cycle disabled"];
  report.pass = true;
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
} finally {
  if (sql) await sql.end({ timeout: 5 });
  if (adminSql) await adminSql.end({ timeout: 5 });
  if (started) { try { exec("pg_ctl", ["-D",data,"-m","immediate","-w","stop"]); } catch {} }
  await rm(root, { recursive:true, force:true });
}
