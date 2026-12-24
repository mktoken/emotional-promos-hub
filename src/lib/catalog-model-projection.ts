import { normalizeProductImages } from "@/lib/product-images";
import { normalizeProductCommercialName, resolveProjectedCommercialName } from "@/lib/product-variant-label";

export interface CatalogModelProjectionVariant {
  producto_b2b_id?: string | null;
  sku?: string | null;
  variant_value?: string | null;
  offer_resolution?: string | null;
  oferta_id?: string | null;
  color_code?: string | null;
  material?: string | null;
  image?: unknown;
  card_price?: unknown;
  minimum_quantity?: number | null;
  stock_status?: string | null;
  stock_qty?: number | null;
  public_eligible?: boolean;
}

export interface CatalogModelProjectionRow {
  result_grain?: string | null;
  result_id?: string | null;
  model_id?: string | null;
  model_key?: string | null;
  canonical_model_name?: string | null;
  default_producto_b2b_id?: string | null;
  selected_variant_sku?: string | null;
  selected_variant_value?: string | null;
  search_match?: unknown;
  eligible_variant_count?: number | null;
  variants?: unknown;
  representative_image?: unknown;
  card_price?: unknown;
  card_moq?: number | null;
  availability?: string | null;
  category?: unknown;
  relevance?: number | null;
  total_count?: number | null;
}

export interface CatalogModelCard {
  id: string;
  id_interno: string;
  sku_base: string | null;
  nombre: string | null;
  descripcion: string | null;
  imagenes: unknown;
  precio_desde_mxn: number | null;
  public_price_status: string | null;
  currency: string | null;
  minimum_quantity: number | null;
  categoria_slug: string | null;
  categoria_nombre: string | null;
  subcategoria_slug: string | null;
  subcategoria_nombre: string | null;
  relevance: number | null;
  total_count: number | null;
  model_key: string | null;
  eligible_variant_count: number;
  selected_variant_sku?: string | null;
  is_exact_variant_match?: boolean;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const asNumber = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const asText = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

export const isModelResult = (value: unknown): value is CatalogModelProjectionRow => {
  const row = asRecord(value);
  return row?.result_grain === "MODEL_RESULT" && typeof row.model_key === "string" && Array.isArray(row.variants);
};

export const hasOnlyModelResults = (rows: unknown[]): rows is CatalogModelProjectionRow[] =>
  rows.length > 0 && rows.every(isModelResult);

export const hasModelResults = (rows: unknown[]): boolean => rows.some(isModelResult);

const isProjectionResultGrain = (value: unknown): value is "MODEL_RESULT" | "VARIANT_RESULT" =>
  value === "MODEL_RESULT" || value === "VARIANT_RESULT";

/**
 * A valid V2 page is authoritative even when it contains no model rows.
 * A page made only of standalone VARIANT_RESULT rows is still a valid
 * projection response and must not fall back to the legacy product RPC.
 */
export const isCatalogModelProjectionPayload = (value: unknown): value is CatalogModelProjectionRow[] => {
  if (!Array.isArray(value)) return false;

  return value.every((entry) => {
    const row = asRecord(entry);
    if (!row || !isProjectionResultGrain(row.result_grain)) return false;
    if (typeof row.result_id !== "string") return false;

    const totalCount = row.total_count;
    return totalCount === null || totalCount === undefined || Number.isFinite(Number(totalCount));
  });
};

export const projectionVariants = (row: CatalogModelProjectionRow): CatalogModelProjectionVariant[] =>
  Array.isArray(row.variants)
    ? row.variants.filter((variant): variant is CatalogModelProjectionVariant => asRecord(variant) !== null)
    : [];

export const projectionImageUrls = (image: unknown): string[] => {
  const record = asRecord(image);
  if (record && Array.isArray(record.ordered_sources)) {
    return normalizeProductImages(image);
  }
  return normalizeProductImages(record && "value" in record ? record.value : image);
};

const containsImageRole = (value: unknown, roles: ReadonlySet<string>): boolean => {
  if (Array.isArray(value)) return value.some((item) => containsImageRole(item, roles));
  const record = asRecord(value);
  if (!record) return false;
  if (typeof record.role === "string" && roles.has(record.role)) return true;
  return "value" in record && containsImageRole(record.value, roles);
};

/**
 * Extracts only explicitly model-scoped image sources. Variant and unverified
 * runtime alternatives are intentionally excluded from this set.
 */
export const projectionImageUrlsByRole = (image: unknown, roles: readonly string[]): string[] => {
  const allowedRoles = new Set(roles);
  const record = asRecord(image);
  const orderedSources = record && Array.isArray(record.ordered_sources) ? record.ordered_sources : [image];
  return normalizeProductImages(orderedSources.filter((source) => containsImageRole(source, allowedRoles)));
};

/**
 * Grouped models may display only approved, scoped assets. Runtime public
 * fallbacks remain available to standalone products.
 */
export const approvedProjectionImageUrls = (
  image: unknown,
  roles: readonly string[] = ["MODEL_MASTER", "VARIANT_MASTER", "MASTER"],
): string[] => {
  const allowedRoles = new Set(roles);
  const collect = (source: unknown): string[] => {
    if (Array.isArray(source)) return source.flatMap(collect);
    const record = asRecord(source);
    if (!record) return [];
    if (Array.isArray(record.ordered_sources)) return record.ordered_sources.flatMap(collect);
    if (
      typeof record.role !== "string" ||
      !allowedRoles.has(record.role) ||
      (record.status !== "PUBLIC_READY" && record.status !== "APPROVED")
    ) return [];
    return normalizeProductImages("value" in record ? record.value : record);
  };
  return [...new Set(collect(image))];
};

/**
 * G4 supplier photos are authorized for this catalog by the owner.
 * Only use the exact variant's runtime alternative on G4's official host.
 * The source remains marked unverified in the registry.
 */
export const authorizedG4VariantImageUrls = (image: unknown): string[] => {
  const collect = (source: unknown): string[] => {
    if (Array.isArray(source)) return source.flatMap(collect);
    const record = asRecord(source);
    if (!record) return [];
    if (Array.isArray(record.ordered_sources)) return record.ordered_sources.flatMap(collect);
    if (record.role !== "PUBLIC_RUNTIME_ALTERNATIVE" || record.status !== "UNVERIFIED") return [];
    return normalizeProductImages("value" in record ? record.value : record).filter((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password && !url.port &&
          (url.hostname === "g4mexico.com.mx" || url.hostname === "www.g4mexico.com.mx");
      } catch {
        return false;
      }
    });
  };
  return [...new Set(collect(image))];
};

export const modelProjectionToCatalogCard = (row: CatalogModelProjectionRow): CatalogModelCard | null => {
  const modelKey = asText(row.model_key);
  const id = asText(row.default_producto_b2b_id) || asText(row.result_id);
  if (!modelKey || !id) return null;

  const category = asRecord(row.category);
  const selectedSku = asText(row.selected_variant_sku);
  const selectedVariant = selectedSku
    ? projectionVariants(row).find((variant) =>
        variant.public_eligible !== false && asText(variant.sku)?.toLowerCase() === selectedSku.toLowerCase())
    : undefined;
  const searchKind = asText(asRecord(row.search_match)?.kind);
  const exactMatch = Boolean(selectedVariant && (searchKind === "variant_sku" || searchKind === "provider_sku"));
  const price = asRecord(selectedVariant ? selectedVariant.card_price : row.card_price);
  const amount = price?.amount_mxn == null ? null : asNumber(price.amount_mxn);
  const images = selectedVariant
    ? [
        ...approvedProjectionImageUrls(selectedVariant.image, ["VARIANT_MASTER"]),
        ...authorizedG4VariantImageUrls(selectedVariant.image),
        ...approvedProjectionImageUrls(row.representative_image, ["MODEL_MASTER", "MASTER"]),
      ]
    : approvedProjectionImageUrls(row.representative_image);
  const eligibleVariantCount = asNumber(row.eligible_variant_count) ?? projectionVariants(row).length;

  return {
    id: asText(selectedVariant?.producto_b2b_id) || id,
    id_interno: modelKey,
    sku_base: asText(row.selected_variant_sku),
    nombre: asText(row.canonical_model_name) || modelKey,
    descripcion: null,
    imagenes: [...new Set(images)],
    precio_desde_mxn: amount,
    public_price_status: asText(price?.status),
    currency: asText(price?.currency) || "MXN",
    minimum_quantity: asNumber(selectedVariant ? selectedVariant.minimum_quantity : row.card_moq),
    categoria_slug: asText(category?.slug),
    categoria_nombre: asText(category?.name),
    subcategoria_slug: asText(category?.subcategory_slug),
    subcategoria_nombre: asText(category?.subcategory_name),
    relevance: asNumber(row.relevance),
    total_count: asNumber(row.total_count),
    model_key: modelKey,
    eligible_variant_count: eligibleVariantCount,
    selected_variant_sku: asText(row.selected_variant_sku),
    is_exact_variant_match: exactMatch,
  };
};

export const projectionToCatalogCard = (row: CatalogModelProjectionRow): CatalogModelCard | null => {
  if (row.result_grain === "MODEL_RESULT") return modelProjectionToCatalogCard(row);
  if (row.result_grain !== "VARIANT_RESULT") return null;

  const id = asText(row.default_producto_b2b_id) || asText(row.result_id);
  if (!id) return null;

  const category = asRecord(row.category);
  const price = asRecord(row.card_price);
  return {
    id,
    id_interno: asText(row.selected_variant_sku) || id,
    sku_base: asText(row.selected_variant_sku),
    nombre: asText(row.canonical_model_name) || id,
    descripcion: null,
    imagenes: row.representative_image ?? null,
    precio_desde_mxn: asNumber(price?.amount_mxn),
    public_price_status: asText(price?.status),
    currency: asText(price?.currency) || "MXN",
    minimum_quantity: asNumber(row.card_moq),
    categoria_slug: asText(category?.slug),
    categoria_nombre: asText(category?.name),
    subcategoria_slug: asText(category?.subcategory_slug),
    subcategoria_nombre: asText(category?.subcategory_name),
    relevance: asNumber(row.relevance),
    total_count: asNumber(row.total_count),
    model_key: null,
    eligible_variant_count: 1,
  };
};

/** Resolve technical model labels with the public record for that card. */
export const needsCatalogCommercialName = (card: CatalogModelCard): boolean =>
  Boolean(card.model_key && !normalizeProductCommercialName(card.nombre));

export const resolveCatalogCardPublicNames = (
  cards: CatalogModelCard[],
  records: readonly { id: string | null; datos_generales: unknown }[],
): CatalogModelCard[] => {
  const publicData = new Map(records.filter((record) => record.id).map(
    (record) => [record.id, record.datos_generales] as const,
  ));
  return cards.map((card) => {
    if (!needsCatalogCommercialName(card) || !publicData.has(card.id)) return card;
    return {
      ...card,
      nombre: resolveProjectedCommercialName(
        card.nombre, publicData.get(card.id), [card.model_key, card.sku_base],
      ) ?? "Producto",
    };
  });
};

/** Select the exact public variant returned by the projection. Never substitute
 * another variant when a requested SKU has become unavailable. */
export function findProjectedVariantIndex(
  variants: readonly { sku_variante?: string; producto_b2b_id?: string }[],
  requestedSku?: string | null,
  defaultSku?: string | null,
  defaultProductId?: string | null,
): number {
  const normalizeSku = (value?: string | null) => value?.trim().toLowerCase() || null;
  const requested = normalizeSku(requestedSku);
  const sku = requested ?? normalizeSku(defaultSku);
  if (sku) {
    const matches = variants.flatMap((variant, index) =>
      normalizeSku(variant.sku_variante) === sku ? [index] : [],
    );
    if (matches.length) {
      return matches.find((index) => variants[index].producto_b2b_id === defaultProductId) ?? matches[0];
    }
    if (requested) return -1;
  }
  const defaultIndex = variants.findIndex((variant) => variant.producto_b2b_id === defaultProductId);
  return defaultIndex >= 0 ? defaultIndex : variants.length ? 0 : -1;
}
