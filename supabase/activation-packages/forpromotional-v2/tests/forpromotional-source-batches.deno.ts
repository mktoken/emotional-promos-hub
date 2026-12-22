import { captureForPromotionalInBatches } from "../functions/_shared/forpromotional-source-batches.ts";
import type { SourceCapture } from "../functions/_shared/forpromotional-source-page.ts";

function assert(condition: unknown, message = "assertion failed"): asserts condition {
  if (!condition) throw new Error(message);
}
function fixture(): SourceCapture {
  const manifest = Array.from({ length: 405 }, (_, i) => ({
    variant_key: "key-" + i, variant_hash: "a".repeat(64), api_occurrences: i < 3 ? 2 : 1,
  }));
  const records = manifest.flatMap((m) => Array.from({ length: m.api_occurrences },
    () => ({ key: m.variant_key })));
  return { fingerprint: "b".repeat(64), manifest, records };
}

Deno.test("sends bounded batches with all duplicate records in manifest order", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  await captureForPromotionalInBatches(fixture(), "candidate", "claim", async (name, args) => {
    calls.push({ name, args });
    return { ok: true, finalized: false };
  });
  assert(calls.length === 5);
  assert(calls[0].name === "pe_forpromotional_capture_begin_v2");
  assert(calls[4].name === "pe_forpromotional_capture_finalize_v2");
  const batches = calls.slice(1, 4);
  assert(JSON.stringify(batches.map((c) => c.args.p_offset)) === "[0,200,400]");
  assert(JSON.stringify(batches.map((c) => (c.args.p_records as unknown[]).length)) === "[203,200,5]");
});

Deno.test("a finalized session is not captured again", async () => {
  let calls = 0;
  await captureForPromotionalInBatches(fixture(), "candidate", "claim", async () => {
    calls++;
    return { ok: true, finalized: true };
  });
  assert(calls === 1);
});

Deno.test("invalid counts and interrupted batches stop the cycle", async () => {
  const invalid = fixture();
  invalid.records.pop();
  let calls = 0;
  try {
    await captureForPromotionalInBatches(invalid, "candidate", "claim", async () => {
      calls++;
      return { ok: true, finalized: false };
    });
    throw new Error("expected invalid counts to fail");
  } catch (error) {
    assert(error instanceof Error && error.message === "source capture record count mismatch");
  }
  assert(Number(calls) === 0);
  try {
    await captureForPromotionalInBatches(fixture(), "candidate", "claim", async () => {
      calls++;
      return calls === 2 ? { ok: false } : { ok: true, finalized: false };
    });
    throw new Error("expected batch to fail");
  } catch (error) {
    assert(error instanceof Error && error.message === "source capture batch not confirmed");
  }
  assert(calls === 2);
});
