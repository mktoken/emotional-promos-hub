import process from "node:process";
// Local test adapter for the real Edge handlers. All non-loopback fetches are denied.
const env = (name: string) => Deno.env.get(name) ?? "";
const realFetch = globalThis.fetch.bind(globalThis);
const base = env("SUPABASE_URL");
const provider = "https://api-external-clients.4promotional.net/api/products";
const pg = env("PE_POSTGREST_URL");
const sync = env("PE_SYNC_URL");
const fail = env("PE_FAIL_BATCH_OFFSET");
const shift = Number(env("PE_CLOCK_SHIFT_MS") || 0);
const stopAt = env("PE_STOP_AT");
const kind = env("PE_HANDLER_KIND");
async function barrier(stage: string): Promise<never> {
  await realFetch(base + "/barrier?stage=" + stage);
  return await new Promise<never>(() => {});
}
if (shift) {
  const RealDate = Date;
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length ? args : [target.now() + shift], newTarget);
    },
    get(target, property, receiver) {
      if (property === "now") return () => target.now() + shift;
      return Reflect.get(target, property, receiver);
    },
  });
}
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  let destination: string;
  let name = "";
  if (url.origin + url.pathname === provider) {
    destination = base + "/provider";
  } else if (url.origin === base && url.pathname.startsWith("/rest/v1/")) {
    name = url.pathname.slice("/rest/v1/".length);
    if ((fail || stopAt === "before_batch") && name === "rpc/pe_forpromotional_capture_batch_v2") {
      const body = await request.clone().json();
      if (stopAt === "before_batch" && body.p_offset === 200) await barrier("before_batch");
      if (fail && body.p_offset === Number(fail)) {
        return new Response(JSON.stringify({message:"local test interruption"}), {
          status: 503, headers: {"content-type":"application/json"},
        });
      }
    }
    destination = pg + "/" + name + url.search;
  } else if (url.origin === base && url.pathname === "/functions/v1/sync-forpromotional-products-v2") {
    destination = sync + "/" + url.search;
  } else {
    throw new Error("Local test adapter rejected a non-test destination");
  }
  const headers = new Headers(request.headers);
  if (destination.startsWith(pg + "/")) {
    headers.delete("authorization");
    headers.delete("apikey");
  }
  const start = performance.now();
  const response = await realFetch(new Request(destination, {
    method: request.method, headers, body: request.body,
    // Deno requires duplex for streaming request bodies.
    ...(request.body ? {duplex: "half"} : {}),
  } as RequestInit));
  if (stopAt === "after_activate" && name === "rpc/pe_forpromotional_cycle_activate_v1" && response.ok) {
    await barrier("after_activate");
  }
  if (name === "rpc/pe_forpromotional_cycle_certify_v1") {
    console.error("PE_METRIC " + JSON.stringify({name, ms: performance.now() - start, status: response.status}));
  }
  return response;
};
const serve = Deno.serve;
Object.defineProperty(Deno, "serve", {
  configurable: true,
  value: (handler: Deno.ServeHandler) => serve({
    hostname: "127.0.0.1", port: Number(env("PE_PORT")), onListen: () => {},
  }, async (req: Request, info: Deno.ServeHandlerInfo) => {
    const url = new URL(req.url);
    if (kind !== "sync" || req.method === "OPTIONS" || url.searchParams.get("mode") !== "shadow_write") {
      return await handler(req, info);
    }
    const cpu = process.cpuUsage();
    const start = performance.now();
    let status = 500;
    try {
      const response = await handler(req, info);
      status = response.status;
      return response;
    } finally {
      const delta = process.cpuUsage(cpu);
      console.error("PE_SYNC_INVOCATION " + JSON.stringify({
        offset: Number(url.searchParams.get("offset") ?? 0), status,
        cpu_user_us: delta.user, cpu_system_us: delta.system, wall_ms: performance.now() - start,
      }));
    }
  }),
});
await import(env("PE_HANDLER_URL"));
