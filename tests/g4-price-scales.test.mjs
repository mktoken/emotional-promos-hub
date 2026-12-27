import assert from "node:assert/strict";
import test from "node:test";
import { planG4PriceScales } from "../supabase/functions/_shared/g4-price-scales.ts";

const scale = (min_qty, precio) => ({ min_qty, precio });

test("an empty ladder requires review", () => {
  assert.deepEqual(planG4PriceScales([]), {
    status: "review", reason: "empty_scales", invalid_count: 0, conflicts: [],
  });
});

test("zero range and zero price require review", () => {
  assert.deepEqual(planG4PriceScales([scale(0, 0)]), {
    status: "review", reason: "invalid_scales", invalid_count: 1, conflicts: [],
  });
});

test("missing, negative, fractional and non-finite values are rejected", () => {
  for (const row of [
    scale(null, 12), scale(0, 12), scale(-1, 12), scale(1.5, 12),
    scale(1, null), scale(1, -1), scale(1, Infinity), scale(1, NaN),
  ]) {
    assert.equal(planG4PriceScales([row]).status, "review");
  }
});

test("one invalid row preserves the entire previous ladder", () => {
  const plan = planG4PriceScales([scale(1, 10), scale(0, 0)]);
  assert.equal(plan.status, "review");
  assert.equal(plan.reason, "invalid_scales");
  assert.equal(plan.invalid_count, 1);
});

test("valid tiers are retained and exact duplicates are removed", () => {
  assert.deepEqual(planG4PriceScales([scale(1, 10), scale(25, 9), scale(1, 10)]), {
    status: "ready",
    tiers: [{ min_qty: 1, unit_cost: 10 }, { min_qty: 25, unit_cost: 9 }],
  });
});

test("different prices at one quantity require review", () => {
  assert.deepEqual(planG4PriceScales([scale(1, 12), scale(1, 10)]), {
    status: "review", reason: "conflicting_prices", invalid_count: 0,
    conflicts: [{ min_qty: 1, unit_costs: [10, 12] }],
  });
});

test("all conflicting quantities are retained for review", () => {
  const plan = planG4PriceScales([
    scale(1, 93.68), scale(1, 89), scale(1000, 93.68), scale(1000, 89),
  ]);
  assert.equal(plan.status, "review");
  assert.deepEqual(plan.conflicts, [
    { min_qty: 1, unit_costs: [89, 93.68] },
    { min_qty: 1000, unit_costs: [89, 93.68] },
  ]);
});

test("validation does not mutate the source", () => {
  const input = [scale(25, 9), scale(1, 10), scale(1, 10)];
  const before = structuredClone(input);
  planG4PriceScales(input);
  assert.deepEqual(input, before);
});
