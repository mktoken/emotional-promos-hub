import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  loadForPromotionalSourcePage,
  parseForPromotionalSourcePage,
} from "../functions/_shared/forpromotional-source-page.ts";

const page = {
  found: true, fingerprint_version: 3, source_fingerprint: "a".repeat(64),
  record_count: 3, unique_count: 2, duplicate_count: 1,
  page_variant_count: 1, complete: false, records: [{ id: "A" }, { id: "A" }],
};

describe("ForPromotional private daily source", () => {
  it("reads existing pages without claiming or fetching", async () => {
    let fetches = 0;
    const result = await loadForPromotionalSourcePage({
      offset: 1, limit: 1, read: async () => page,
      claim: async () => { throw new Error("unexpected claim"); },
      capture: async () => { throw new Error("unexpected capture"); },
      fetchSource: async () => { fetches++; throw new Error("unexpected fetch"); },
    });
    expect(result.fingerprint).toBe(page.source_fingerprint);
    expect(fetches).toBe(0);
  });

  it("rejects a missing later page without fetching", async () => {
    let fetched = false;
    let rejected = false;
    try {
      await loadForPromotionalSourcePage({
        offset: 1, limit: 1, read: async () => ({ found: false }),
        claim: async () => "claim",
        capture: async () => {},
        fetchSource: async () => { fetched = true; throw new Error("unexpected fetch"); },
      });
    } catch {
      rejected = true;
    }
    expect(rejected).toBe(true);
    expect(fetched).toBe(false);
  });

  it("rejects inconsistent counts and fingerprint versions", () => {
    for (const patch of [{ record_count: 2 }, { fingerprint_version: 2 }, { records: [] }]) {
      let rejected = false;
      try { parseForPromotionalSourcePage({ ...page, ...patch }, 0, 1); } catch { rejected = true; }
      expect(rejected).toBe(true);
    }
  });

  it("keeps SQL capture private, bound to V3, and reversible", () => {
    const sql = readFileSync(new URL("../25_forpromotional_daily_source_snapshot.sql", import.meta.url), "utf8");
    const rollback = readFileSync(new URL("../26_rollback_forpromotional_daily_source_snapshot.sql", import.meta.url), "utf8");
    expect(sql).toContain("pe_forpromotional_claim_source_v1");
    expect(sql).toContain("pe_forpromotional_variant_hash_v3");
    expect(sql).toContain("pe_forpromotional_bind_snapshot_v3");
    expect(sql).toContain("daily_cycle_already_completed");
    expect(sql).toContain("retry_backoff");
    expect(sql).toContain("REVOKE ALL ON FUNCTION");
    expect(rollback).toContain("pause automatic cycle before rollback");
    expect(rollback).toContain("SET SCHEMA pe_forpromotional_source_v1_archive");
    expect(rollback).not.toContain("CASCADE");
  });
});
