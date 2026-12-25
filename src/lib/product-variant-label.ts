const LABEL_KEYS = [
  "name",
  "label",
  "value",
  "color_nombre",
  "color",
  "nombre",
  "variant_value",
  "variant",
  "title",
  "text",
] as const;

const TECHNICAL_EMPTY_VALUE = /^(?:other\s*:\s*)?(?:unresolved|unknown|n\/a|none|null)$/i;

const normalizeVariantText = (value: string): string | null => {
  const normalized = value.trim();
  if (!normalized || normalized === "[object Object]") return null;

  const parts = normalized
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const colorNamePart = parts.find((part) => /^color\s*name\s*:/i.test(part));
  const colorPart = parts.find((part) => /^color\s*:/i.test(part));
  const candidatePart = colorNamePart ?? colorPart;

  if (candidatePart) {
    const candidate = candidatePart.replace(/^color(?:\s*name)?\s*:\s*/i, "").trim();
    return candidate && !TECHNICAL_EMPTY_VALUE.test(candidate) ? candidate : null;
  }

  if (
    TECHNICAL_EMPTY_VALUE.test(normalized) ||
    /^g4\s+provider\s+model\b/i.test(normalized) ||
    /^g4_[a-z0-9_]+$/i.test(normalized)
  ) {
    return null;
  }

  return normalized;
};

/**
 * Normalizes the provider/public variant label without coercing objects to
 * "[object Object]". Unknown object shapes intentionally return null so the
 * caller can use its existing neutral fallback instead of inventing a label.
 */
export function normalizeProductVariantLabel(value: unknown, depth = 0, seen = new Set<object>()): string | null {
  if (depth > 4 || value === null || value === undefined) return null;

  if (typeof value === "string") {
    return normalizeVariantText(value);
  }

  if (typeof value === "number" && Number.isFinite(value)) return String(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = normalizeProductVariantLabel(item, depth + 1, seen);
      if (normalized) return normalized;
    }
    return null;
  }

  if (typeof value !== "object" || seen.has(value)) return null;
  seen.add(value);

  const record = value as Record<string, unknown>;
  for (const key of LABEL_KEYS) {
    if (!(key in record)) continue;
    const normalized = normalizeProductVariantLabel(record[key], depth + 1, seen);
    if (normalized) return normalized;
  }

  return null;
}

/** A color label must be readable even when the provider code is missing. */
export function normalizePublicColorLabel(value: unknown): string | null {
  const label = normalizeProductVariantLabel(value);
  if (!label || /^color por confirmar$/i.test(label) || /^[+-]?\d+(?:[.,]\d+)?$/u.test(label)) {
    return null;
  }
  return label;
}

/** Keep numeric provider identifiers available as variant references, never color names. */
export function normalizePublicVariantReference(value: unknown): string | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  }
  if (typeof value !== "string") return null;
  const reference = value.trim();
  return /^\d+$/u.test(reference) ? reference : null;
}

/** Resolve a color without exposing a provider identifier as its name. */
export function resolveProductVariantLabel(
  existing: unknown,
  context: { color_nombre?: unknown; color_code?: unknown; variant_value?: unknown },
): string | null {
  const code = typeof context.color_code === "string" || typeof context.color_code === "number"
    ? String(context.color_code).trim().toLocaleLowerCase("es-MX") : "";
  for (const value of [existing, context.color_nombre, context.variant_value]) {
    const label = normalizePublicColorLabel(value);
    if (!label || (code && label.toLocaleLowerCase("es-MX") === code)) continue;
    return label;
  }
  return null;
}

/**
 * Returns only a readable commercial model name. Technical provider labels
 * intentionally return null so callers can use a neutral existing fallback.
 */
export function normalizeProductCommercialName(value: unknown): string | null {
  const normalized = normalizeProductVariantLabel(value);
  if (!normalized) return null;
  if (/^g4\s+provider\s+model\b/i.test(normalized) || /^g4_[a-z0-9_]+$/i.test(normalized)) {
    return null;
  }
  return normalized;
}

/** Use a commercial name from the model or its exact public product record.
 * Technical identifiers and the generic placeholder are not product names. */
export function resolveProjectedCommercialName(
  modelName: unknown,
  publicData: unknown,
  identifiers: readonly (string | null | undefined)[] = [],
): string | null {
  const data = publicData && typeof publicData === "object" && !Array.isArray(publicData)
    ? publicData as Record<string, unknown>
    : {};
  const canonical = typeof modelName === "string" ? normalizeProductCommercialName(modelName) : null;
  if (canonical && canonical.toLowerCase() !== "producto") return canonical;
  const ids = new Set(identifiers.map((id) => id?.trim().toLowerCase()).filter(Boolean));
  for (const candidate of [data.nombre, data.modelo_comercial, data.name, data.title]) {
    if (typeof candidate !== "string") continue;
    const name = normalizeProductCommercialName(candidate);
    if (name && name.toLowerCase() !== "producto" && !ids.has(name.toLowerCase())) return name;
  }
  return null;
}
