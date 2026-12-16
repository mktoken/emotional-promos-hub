import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveForPromotionalApiCost } from "../functions/_shared/forpromotional-api-cost";

type CommercialCase = {
  name: string;
  input: Record<string, unknown>;
  expected?: Record<string, unknown>;
  raises?: boolean;
};
const sql = readFileSync(new URL("./forpromotional-commercial-parity.sql", import.meta.url), "utf8");
const cases = JSON.parse(sql.match(/\$cases\$([\s\S]*?)\$cases\$/)![1]) as CommercialCase[];
const install = readFileSync(new URL("../22_forpromotional_certification_integrity_v3.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../23_rollback_forpromotional_certification_integrity_v3.sql", import.meta.url), "utf8");

describe("ForPromotional commercial certification parity", () => {
  it.each(cases)("$name", ({ input, expected, raises }) => {
    if (raises) {
      expect(() => resolveForPromotionalApiCost(input)).toThrow();
    } else {
      expect(resolveForPromotionalApiCost(input)).toMatchObject({
        ...expected, source: "forpromotional.api.precio_desc",
      });
    }
  });

  it("connects the proposed SQL resolver to certification", () => {
    expect(install).toContain("v_resolution := public.pe_forpromotional_resolve_api_cost_v3(v_raw)");
    expect(install).toContain("v_resolution->>'commercial_mode' IS DISTINCT FROM p_variant.commercial_mode");
    for (const reason of ["conflicting_commercial_flags", "missing_or_invalid_precio_desc", "precio_desc_above_precio"]) {
      expect(install).toContain(reason);
    }
  });

  it("keeps rollback guarded and preserves evidence", () => {
    expect(rollback).toContain("pg_try_advisory_xact_lock");
    expect(rollback).toContain("IN ACCESS EXCLUSIVE MODE NOWAIT");
    expect(rollback).toContain("function definition or permissions changed");
    expect(rollback).toContain("forpromotional_certification_v3_rollback_archive");
    expect(rollback).toContain("to_jsonb(v)");
    expect(rollback).toContain("DROP TABLE public.forpromotional_atomic_snapshot_variants RESTRICT");
    expect(rollback).not.toMatch(/\bCASCADE\b/i);
  });
});
