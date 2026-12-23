export type PublicProductSpecification = { label: string; value: string };

const capacityValue = /[0-9]+(?:[.,][0-9]+)?\s*(?:mililitros?|centilitros?|litros?|ml|cl|cc|l)\b/iu.source;
const dimensionsValue = /[0-9]+(?:[.,][0-9]+)?(?:\s*[x×]\s*[0-9]+(?:[.,][0-9]+)?){1,2}\s*(?:mm|cm|m|pulgadas?)\b/iu.source;
const packagingContext = /\b(?:cajas?|empaques?|embalajes?|paquetes?|bultos?|packaging|impresi[oó]n|personalizaci[oó]n)\b/iu;

// Accept only a labeled value with units in the already-public description.
// Ambiguous or conflicting values are left for review.
function labeledValue(description: string, label: string, value: string): string | null {
  const pattern = new RegExp(
    "(?:^|[\\n\\r;|]|[.!?]\\s+)\\s*(" + label + ")\\s*:\\s*(" + value + ")(?=\\s*(?:[.;|,\\n\\r]|$))",
    "giu",
  );
  const found = new Map<string, string>();
  for (const match of description.matchAll(pattern)) {
    // Generic labels are ambiguous anywhere in descriptions that mention packaging or printing.
    const explicitProductLabel = /\b(?:producto|art[ií]culo)\b/iu.test(match[1]);
    if (!explicitProductLabel && packagingContext.test(description)) continue;
    const candidate = match[2].trim().replace(/\s+/g, " ");
    const numbers = candidate.match(/[0-9]+(?:[.,][0-9]+)?/g) ?? [];
    if (!numbers.length || numbers.some((n) => Number(n.replace(",", ".")) <= 0)) continue;
    found.set(candidate.toLowerCase().replace(/\s+/g, ""), candidate);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

// Curated fields take precedence. The description fallback never supplies units.
export function publicProductSpecifications(value: unknown): PublicProductSpecification[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const data = value as Record<string, unknown>;
  const raw = data.especificaciones_publicas;
  const specs = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown> : {};
  const description = typeof data.descripcion === "string" ? data.descripcion : "";
  const labels = [
    ["capacidad", "Capacidad", "capacidad(?:\\s+(?:del\\s+producto|del\\s+art[ií]culo))?", capacityValue],
    ["medidas", "Medidas", "(?:medidas|dimensiones)(?:\\s+(?:del\\s+producto|del\\s+art[ií]culo))?", dimensionsValue],
  ] as const;
  return labels.flatMap(([key, label, pattern, valuePattern]) => {
    const item = specs[key];
    const result = typeof item === "string" && item.trim()
      ? item.trim() : labeledValue(description, pattern, valuePattern);
    return result ? [{ label, value: result }] : [];
  });
}
