export type PublicProductSpecification = { label: string; value: string };

const capacityValue = /[0-9]+(?:[.,][0-9]+)?\s*(?:mililitros?|centilitros?|litros?|ml|cl|cc|l)\b/iu.source;
const dimension = /(?:[Ø⌀]\s*)?[0-9]+(?:[.,][0-9]+)?(?:\s*[x×]\s*[0-9]+(?:[.,][0-9]+)?){1,2}\s*(?:mm|cm|m|pulgadas?)\b/iu.source;
const withLid = dimension + /\s*\.?\s*\((?:sin|con)\s+tapa\)/iu.source;
const lidPair = withLid + /\s*(?:y|e|;)\s*/iu.source + withLid;
const dimensionsValue = "(?:" + lidPair + "|" + withLid + "|" + dimension + "(?!\\s*\\.?\\s*\\((?:sin|con)\\s+tapa\\)))";
const packagingContext = /\b(?:cajas?|empaques?|embalajes?|paquetes?|bultos?|packaging|impresi[oó]n|personalizaci[oó]n)\b/iu;

// Decode the supported supplier entities as plain text for display and parsing.
export function normalizePublicProductDescription(value: string): string {
  return value.replace(/&(?:nbsp|#160|#x0*a0);/giu, " ")
    .replace(/&Oslash;/giu, "Ø")
    .replace(/&times;/giu, "×")
    .replace(/\u00a0/g, " ");
}

// Accept only labeled values with units. Generic packaging or printing values
// and conflicting values remain excluded.
function labeledValue(description: string, label: string, value: string): string | null {
  const pattern = new RegExp(
    "(?:^|[\\n\\r;|]|[.!?]\\s*|\\)\\s+)\\s*(" + label + ")\\s*:\\s*(" + value +
      ")(?=\\s*(?:[.;|,\\n\\r]|$)|\\s+(?:capacidad|medidas|dimensiones|peso|material(?:es)?)\\s*:)",
    "giu",
  );
  const found = new Map<string, string>();
  for (const match of description.matchAll(pattern)) {
    const explicitProductLabel = /\b(?:producto|art[ií]culo)\b/iu.test(match[1]);
    if (!explicitProductLabel && packagingContext.test(description)) continue;
    const candidate = match[2].trim().replace(/\s+/g, " ");
    const numbers = candidate.match(/[0-9]+(?:[.,][0-9]+)?/g) ?? [];
    if (!numbers.length || numbers.some((n) => Number(n.replace(",", ".")) <= 0)) continue;
    const lids = [...candidate.matchAll(/\((sin|con)\s+tapa\)/giu)].map((m) => m[1].toLowerCase());
    if (lids.length > 1 && new Set(lids).size !== lids.length) continue;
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
  const description = typeof data.descripcion === "string" ? normalizePublicProductDescription(data.descripcion) : "";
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

/** Accepts meaningful material names only, without inventing a material for missing data. */
export function normalizePublicMaterial(item: unknown): string | null {
  if (typeof item !== "string") return null;
  const candidate = item.trim().replace(/\s+/g, " ");
  if (!candidate || candidate.length > 120 || /[<>\[\]]|por confirmar|por definir|desconocido|sin informaci[oó]n|sin datos|no disponible/iu.test(candidate)) return null;
  if (/^(?:null|undefined|unknown|n\/a|n\/d|no aplica|pendiente|s\/d|n\.?a\.?)$/iu.test(candidate)) return null;
  if (!/\p{L}/u.test(candidate) || packagingContext.test(candidate)) return null;
  return candidate;
}

/** Product-level material from curated public fields or an explicit public label. */
export function publicProductMaterial(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const raw = data.especificaciones_publicas;
  const specs = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown> : {};
  const alternateMaterials = Array.isArray(specs.materiales)
    ? [...new Set(specs.materiales.map(normalizePublicMaterial).filter((item): item is string => Boolean(item)))]
    : [];
  const joinedMaterials = alternateMaterials.join(", ");
  const curated = normalizePublicMaterial(specs.material) ?? normalizePublicMaterial(specs.materiales) ??
    (joinedMaterials.length <= 120 ? normalizePublicMaterial(joinedMaterials) : alternateMaterials[0] ?? null);
  if (curated) return curated;
  if (typeof data.descripcion !== "string") return null;
  const description = normalizePublicProductDescription(data.descripcion);
  const pattern = /(?:^|[.;|\n\r])\s*(material(?:es)?(?:\s+del\s+(?:producto|art[ií]culo))?)\s*:\s*([^.;|\n\r]{1,120})(?=[.;|\n\r]|$)/giu;
  const found = new Map<string, string>();
  for (const match of description.matchAll(pattern)) {
    if (!/\b(?:producto|art[ií]culo)\b/iu.test(match[1]) && packagingContext.test(description)) continue;
    const candidate = normalizePublicMaterial(match[2]);
    if (candidate) found.set(candidate.toLocaleLowerCase("es-MX"), candidate);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}
