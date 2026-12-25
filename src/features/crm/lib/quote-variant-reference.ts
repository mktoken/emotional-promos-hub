import type { SafeProductMatch } from "./product-lookup";

export interface QuoteVariantIdentity {
  offerId: string | null;
  reference: string | null;
  sku: string | null;
}

const identityText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** Identidad pública conservada por línea, también en el JSON de la partida formal. */
export function readQuoteVariantIdentity(raw: unknown): QuoteVariantIdentity {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return {
    offerId: identityText(o.oferta_id),
    reference: identityText(o.referencia_variante),
    sku: identityText(o.sku_variante),
  };
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};

/** Remove identity and price references belonging to the previously linked product. */
export function unlinkQuoteProduct(raw: unknown): Record<string, unknown> {
  const {
    __product_ref, producto_id, oferta_id, referencia_variante, sku_variante,
    material, material_variante, precio_referencia_cliente, subtotal_referencia_cliente,
    ...rest
  } = asRecord(raw);
  void [__product_ref, producto_id, oferta_id, referencia_variante, sku_variante,
    material, material_variante, precio_referencia_cliente, subtotal_referencia_cliente];
  return rest;
}

type ProductIdentity = Pick<SafeProductMatch, "source" | "ref_id">;

export function isSameQuoteProduct(raw: unknown, match: ProductIdentity): boolean {
  const previous = asRecord(raw);
  const previousRef = asRecord(previous.__product_ref);
  if (typeof previousRef.ref_id !== "string") {
    return match.source === "publico" && previous.producto_id === match.ref_id;
  }
  if (previousRef.ref_id !== match.ref_id || previousRef.source !== match.source) return false;
  // Historical rows can omit producto_id while retaining the public search reference.
  // An explicitly conflicting ID still invalidates the old variant.
  if (match.source === "publico") {
    const publicId = previous.producto_id;
    return publicId == null ||
      (typeof publicId === "string" && (!publicId.trim() || publicId.trim() === match.ref_id));
  }
  return previous.producto_id == null;
}

/** Preserve an exact variant only when the new link identifies the same product. */
export function linkQuoteProduct(raw: unknown, match: Pick<SafeProductMatch,
  "source" | "ref_id" | "id_interno" | "sku_base" | "precio_desde_mxn" | "has_scales" | "scales"
>): Record<string, unknown> {
  const previous = asRecord(raw);
  const base = isSameQuoteProduct(previous, match) ? previous : unlinkQuoteProduct(previous);
  return {
    ...base,
    ...(match.source === "publico" ? { producto_id: match.ref_id } : {}),
    __product_ref: {
      source: match.source,
      ref_id: match.ref_id,
      id_interno: match.id_interno,
      sku_base: match.sku_base,
      precio_desde_mxn: match.precio_desde_mxn,
      has_scales: match.has_scales,
      scales: match.scales,
    },
  };
}

/** Public lead lines may predate the CRM search link but still carry a product identity. */
export function initialPublicQuoteProductRef(raw: unknown): Record<string, unknown> | null {
  const line = asRecord(raw);
  const id = typeof line.producto_id === "string" ? line.producto_id.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return {
    source: "publico", ref_id: id,
    id_interno: identityText(line.id_interno),
    sku_base: identityText(line.sku),
    precio_desde_mxn: null, has_scales: false, scales: [],
  };
}

/** Also permits unlinking historical rows that have identity but no search link. */
export function hasQuoteProductLink(raw: unknown): boolean {
  const line = asRecord(raw);
  return Boolean(
    identityText(asRecord(line.__product_ref).ref_id) ||
    identityText(line.producto_id) || identityText(line.oferta_id) ||
    identityText(line.referencia_variante) || identityText(line.sku_variante)
  );
}

/** A search price is not an authoritative replacement for an already selected offer. */
export function priceOnQuoteProductLink(sameProduct: boolean, searchPrice: number | null | undefined): number | undefined {
  if (sameProduct) return undefined;
  return typeof searchPrice === "number" && Number.isFinite(searchPrice) && searchPrice > 0
    ? Math.round(searchPrice * 100) / 100 : 0;
}
