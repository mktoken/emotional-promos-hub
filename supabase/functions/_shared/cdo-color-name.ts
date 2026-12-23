// Preserve the supplier's literal color without stringifying objects or using IDs as names.
export function cdoColorName(color: unknown, fallback?: unknown): string | null {
  const object = color !== null && typeof color === "object" && !Array.isArray(color)
    ? color as Record<string, unknown> : {};
  for (const candidate of [color, object.name, object.nombre, fallback]) {
    if (typeof candidate !== "string") continue;
    const text = candidate.trim();
    if (text && text !== "[object Object]") return text;
  }
  return null;
}
