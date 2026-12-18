import { strict as assert } from "node:assert";
import {
  loadForPromotionalSourcePage,
  parseForPromotionalSourcePage,
} from "../functions/_shared/forpromotional-source-page.ts";

const page = {
  found: true, fingerprint_version: 3, source_fingerprint: "a".repeat(64),
  record_count: 3, unique_count: 2, duplicate_count: 1,
  page_variant_count: 1, complete: false, records: [{ id: "A" }, { id: "A" }],
};

Deno.test("reads a captured page without fetching", async () => {
  const result = await loadForPromotionalSourcePage({
    offset: 0, limit: 1, read: async () => page,
    claim: async () => { throw new Error("unexpected claim"); },
    capture: async () => { throw new Error("unexpected capture"); },
    fetchSource: async () => { throw new Error("unexpected fetch"); },
  });
  assert.equal(result.fingerprint, page.source_fingerprint);
  assert.equal(result.records.length, 2);
});

Deno.test("rejects a missing later page without fetching", async () => {
  let fetched = false;
  await assert.rejects(() => loadForPromotionalSourcePage({
    offset: 1, limit: 1, read: async () => ({ found: false }), claim: async () => "claim",
    capture: async () => {}, fetchSource: async () => { fetched = true; throw new Error("unexpected fetch"); },
  }), /source snapshot missing/);
  assert.equal(fetched, false);
});

Deno.test("rejects inconsistent source metadata", () => {
  for (const changed of [{ fingerprint_version: 2 }, { record_count: 2 }, { records: [] }, { complete: true }]) {
    assert.throws(() => parseForPromotionalSourcePage({ ...page, ...changed }, 0, 1));
  }
});
