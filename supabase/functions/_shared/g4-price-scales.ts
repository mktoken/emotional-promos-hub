// Validate a complete G4 price ladder before replacing any stored scales.
export type G4PriceScale = {
  min_qty: number | null;
  precio: number | null;
};

export type G4ScaleConflict = { min_qty: number; unit_costs: number[] };

export type G4PriceScalePlan =
  | { status: "ready"; tiers: { min_qty: number; unit_cost: number }[] }
  | {
    status: "review";
    reason: "empty_scales" | "invalid_scales" | "conflicting_prices";
    invalid_count: number;
    conflicts: G4ScaleConflict[];
  };

function isValidScale(
  scale: G4PriceScale,
): scale is { min_qty: number; precio: number } {
  return scale.min_qty !== null &&
    Number.isSafeInteger(scale.min_qty) && scale.min_qty > 0 &&
    scale.precio !== null && Number.isFinite(scale.precio) && scale.precio > 0;
}

export function planG4PriceScales(
  scales: readonly G4PriceScale[],
): G4PriceScalePlan {
  if (scales.length === 0) {
    return { status: "review", reason: "empty_scales", invalid_count: 0, conflicts: [] };
  }

  const byMin = new Map<number, Set<number>>();
  let invalidCount = 0;
  for (const scale of scales) {
    if (!isValidScale(scale)) {
      invalidCount++;
      continue;
    }
    const costs = byMin.get(scale.min_qty) ?? new Set<number>();
    costs.add(scale.precio);
    byMin.set(scale.min_qty, costs);
  }

  const conflicts: G4ScaleConflict[] = [];
  for (const [min_qty, costs] of byMin) {
    if (costs.size > 1) {
      conflicts.push({ min_qty, unit_costs: Array.from(costs).sort((a, b) => a - b) });
    }
  }

  // A partially invalid ladder can also be incomplete. Preserve the stored
  // ladder until the source is clarified.
  if (invalidCount > 0 || conflicts.length > 0) {
    return {
      status: "review",
      reason: invalidCount > 0 ? "invalid_scales" : "conflicting_prices",
      invalid_count: invalidCount,
      conflicts,
    };
  }

  const tiers = Array.from(byMin, ([min_qty, costs]) => ({
    min_qty,
    unit_cost: costs.values().next().value as number,
  }));
  return { status: "ready", tiers };
}
