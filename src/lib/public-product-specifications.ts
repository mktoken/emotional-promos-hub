export type PublicProductSpecification = { label: string; value: string };

// Only the curated public projection is accepted. Never infer units from a number.
export function publicProductSpecifications(value: unknown): PublicProductSpecification[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const data = value as Record<string, unknown>;
  const raw = data.especificaciones_publicas;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const specs = raw as Record<string, unknown>;
  const labels = [["capacidad", "Capacidad"], ["medidas", "Medidas"]] as const;
  return labels.flatMap(([key, label]) => {
    const item = specs[key];
    return typeof item === "string" && item.trim() ? [{ label, value: item.trim() }] : [];
  });
}
