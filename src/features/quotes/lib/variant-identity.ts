/** Identidad de oferta emitida por el catálogo público. */
export function normalizeVariantOfferId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const id = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? id.toLowerCase() : undefined;
}

/** Acepta solo una oferta distinta devuelta por la relación canónica del modelo. */
export function resolveSingleVariantOfferId(rows: unknown): string | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const ids = rows.map((row: unknown) => row && typeof row === "object"
    ? normalizeVariantOfferId((row as { oferta_id?: unknown }).oferta_id) : undefined);
  if (ids.some((id) => !id)) return undefined;
  const unique = new Set(ids);
  return unique.size === 1 ? ids[0] : undefined;
}
