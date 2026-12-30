/** Plan repeated supplier records without adding stock or choosing conflicting costs. */
export type ProviderDuplicateDescriptor = {
  key: string | null;
  identity: string | null;
  cost: string | null;
  stock?: string | null;
};

export type ProviderDuplicateDecision = {
  state: "keep" | "duplicate" | "review" | "skip";
  reason?: "identity_conflict" | "missing_cost" | "cost_conflict" | "stock_conflict";
};

export function planProviderDuplicates<T>(
  records: readonly T[],
  describe: (record: T) => ProviderDuplicateDescriptor,
): ProviderDuplicateDecision[] {
  const descriptions = records.map(describe);
  const decisions: ProviderDuplicateDecision[] = records.map(() => ({ state: "keep" }));
  const groups = new Map<string, number[]>();
  descriptions.forEach((d, index) => {
    if (d.key === null || d.key === "") return;
    const group = groups.get(d.key) ?? [];
    group.push(index);
    groups.set(d.key, group);
  });
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const first = descriptions[indices[0]];
    let reason: ProviderDuplicateDecision["reason"];
    if (!first.identity || indices.some((i) => descriptions[i].identity !== first.identity)) {
      reason = "identity_conflict";
    } else if (first.cost === null || indices.some((i) => descriptions[i].cost === null)) {
      reason = "missing_cost";
    } else if (indices.some((i) => descriptions[i].cost !== first.cost)) {
      reason = "cost_conflict";
    } else if (indices.some((i) => descriptions[i].stock !== first.stock)) {
      reason = "stock_conflict";
    }
    if (reason) {
      for (const index of indices) decisions[index] = { state: "review", reason };
    } else {
      for (const index of indices.slice(1)) decisions[index] = { state: "duplicate" };
    }
  }
  return decisions;
}
