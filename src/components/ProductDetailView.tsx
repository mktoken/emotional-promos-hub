import { normalizePublicProductDescription, publicProductMaterial, publicProductSpecifications } from "@/lib/public-product-specifications";
import { useState, useEffect, useRef } from "react";
import {
  ChevronLeft,
  CheckCircle2,
  Minus,
  Plus,
  ClipboardList,
  Loader2,
  Clock,
  MessageSquare,
  ShieldCheck,
  Info,
  Palette,
  ZoomIn,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type {
  ProductColor,
  PersonalizationCapabilities,
  PersonalizationOptionRule,
} from "@/data/mockData";
import { normalizeProductImages } from "@/lib/product-images";
import {
  normalizeProductCommercialName,
  normalizePublicColorLabel,
  normalizePublicVariantReference,
  resolveProductVariantLabel,
  resolveProjectedCommercialName,
} from "@/lib/product-variant-label";
import {
  findGalleryImageIndex,
  getProductGalleryImages,
  getProductMainImageFallbackCandidates,
  getProductTrustedImageCandidates,
  getVisibleGalleryImages,
} from "@/lib/product-gallery";
import {
  isModelResult,
  findProjectedVariantIndex,
  approvedProjectionImageUrls,
  projectionVariants,
  type CatalogModelProjectionRow,
} from "@/lib/catalog-model-projection";
import SafeProductImage from "@/components/catalog/SafeProductImage";
import ProductImageLightbox from "@/components/catalog/ProductImageLightbox";
import {
  fetchPublicProductPriceQuote,
  estimatedLineTotal,
  isValidQuoteQuantity,
  type PublicPriceQuote,
} from "@/features/catalog/lib/public-product-price";
import { normalizeVariantOfferId, resolveSingleVariantOfferId } from "@/features/quotes/lib/variant-identity";
import { PUBLIC_PERSONALIZATION_RULES, type NewQuoteSelectionItem } from "@/features/quotes/lib/quote-selection";


interface ProductDetailViewProps {
  productId: string | null;
  modelKey?: string | null;
  variantSku?: string | null;
  onBack: () => void;
  onAddToQuote: (item: NewQuoteSelectionItem) => void;
}

interface ProductoB2B {
  id: string;
  id_interno: string;
  sku_base: string | null;
  categoria_principal: string | null;
  datos_generales: {
    nombre?: string;
    descripcion?: string;
    clave_producto?: string;
    modelo_comercial?: string;
    entrega_estimada?: string;
    entrega_nota?: string;
    personalizacion_publica?: string;
    precio_nota?: string;
    agregable_a_propuesta?: boolean;
    stock_status_publico?: string;
    personalizacion_capacidades?: PersonalizationCapabilities;
    especificaciones_publicas?: unknown;
  } | null;
  variantes: Array<{
    producto_b2b_id?: string;
    oferta_id?: string;
    variant_identity_value?: string | null;
    variant_identity_sku?: string | null;
    offer_resolution?: string | null;
    sku_variante?: string;
    clave_variante?: string;
    color_nombre?: unknown;
    variant_reference?: string | null;
    color_hex?: string;
    stock_total?: number;
    agregable_a_propuesta?: boolean;
    imagen_url?: string;
    material?: string;
    disponibilidad?: string;
    minimum_quantity?: number | null;
    variantLabelKnown?: boolean;
    imageCandidates?: string[];
    sku_scope?: string;
  }> | null;
  imagenes: unknown[] | null;
  modelSharedImages?: string[];
  motor_de_personalizacion: Record<string, unknown> | null;
  activo: boolean | null;
  updated_at: string | null;
}

interface PublicProductVariantContext {
  producto_b2b_id: string;
  oferta_id: string;
  display_sku: string | null;
  sku_scope: string;
  variant_value: string | null;
  color_code: string | null;
  color_nombre: string | null;
  material: string | null;
  stock_status: string;
  stock_qty: number | null;
}

const normalizeOptionalText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const normalizePositiveInteger = (value: unknown): number | undefined => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : undefined;
};

const initialQuantityForMinimum = (minimumQuantity: unknown): number =>
  Math.max(100, normalizePositiveInteger(minimumQuantity) ?? 100);

const minimumQuantityForCorrection = (minimumQuantity: unknown): number =>
  normalizePositiveInteger(minimumQuantity) ?? 1;

const isSyntheticProviderVariantSku = (value: string): boolean => /^(FP|CDO)\|/i.test(value);

const enrichLegacyProductWithVariantContext = (
  product: ProductoB2B,
  contexts: PublicProductVariantContext[],
): ProductoB2B => {
  if (!product.variantes?.length || !contexts.length) return product;

  const contextByOfferId = new Map(contexts.map((context) => [context.oferta_id, context]));
  const variantes = product.variantes.map((variant) => {
    const context = variant.oferta_id ? contextByOfferId.get(variant.oferta_id) : undefined;
    if (!context) {
      const colorName = normalizePublicColorLabel(variant.color_nombre);
      return {
        ...variant,
        variant_reference: colorName
          ? null
          : normalizePublicVariantReference(variant.variant_reference) ??
            normalizePublicVariantReference(variant.color_nombre),
      };
    }

    const currentSku = normalizeOptionalText(variant.sku_variante ?? variant.clave_variante);
    const contextSku = normalizeOptionalText(context.display_sku);
    const resolvedSku = currentSku && !isSyntheticProviderVariantSku(currentSku) ? currentSku : contextSku;
    const observedStock = typeof context.stock_qty === "number" ? context.stock_qty : variant.stock_total;
    const observedStatus = normalizeOptionalText(context.stock_status) ?? variant.disponibilidad;
    const hasAvailableStock =
      typeof observedStock === "number" &&
      observedStock > 0 &&
      typeof observedStatus === "string" &&
      ["available", "disponible"].includes(observedStatus.toLowerCase());
    const resolvedColorName = resolveProductVariantLabel(variant.color_nombre, context);
    const variantReference = resolvedColorName
      ? null
      : normalizePublicVariantReference(context.color_code) ??
        normalizePublicVariantReference(context.variant_value) ??
        normalizePublicVariantReference(variant.variant_reference) ??
        normalizePublicVariantReference(variant.color_nombre);

    return {
      ...variant,
      sku_variante: resolvedSku ?? variant.sku_variante,
      clave_variante: resolvedSku ?? variant.clave_variante,
      color_nombre: resolvedColorName,
      variant_reference: variantReference,
      stock_total: observedStock,
      disponibilidad: observedStatus,
      agregable_a_propuesta: variant.agregable_a_propuesta ?? hasAvailableStock,
      material: variant.material ?? context.material ?? undefined,
      sku_scope: variant.sku_scope ?? context.sku_scope,
    };
  });

  return { ...product, variantes };
};

const modelProjectionToProduct = (
  row: CatalogModelProjectionRow,
  fallbackProductId: string | null,
): { product: ProductoB2B; variantProductIds: string[] } | null => {
  if (!isModelResult(row)) return null;
  const projectedDefaultProductId = row.default_producto_b2b_id ?? fallbackProductId ?? null;
  const variants = projectionVariants(row)
    .filter((variant) => variant.public_eligible !== false)
    .map((variant) => {
      const variantProductId = variant.producto_b2b_id ?? fallbackProductId ?? "";
      const imageCandidates = approvedProjectionImageUrls(variant.image, ["VARIANT_MASTER"]);
      const stock = Number(variant.stock_qty ?? 0);
      const minimumQuantity =
        normalizePositiveInteger(variant.minimum_quantity) ??
        (variantProductId === projectedDefaultProductId ? normalizePositiveInteger(row.card_moq) : undefined);
      const normalizedVariantLabel = normalizePublicColorLabel(variant.variant_value);
      const variantReference = normalizedVariantLabel
        ? null
        : normalizePublicVariantReference(variant.color_code) ??
          normalizePublicVariantReference(variant.variant_value);
      const directVariantSku = typeof variant.sku === "string" && variant.sku.trim() ? variant.sku.trim() : null;
      const variantSku =
        directVariantSku ??
        (variantProductId && variantProductId === projectedDefaultProductId ? row.selected_variant_sku : null);
      return {
        producto_b2b_id: variantProductId,
        oferta_id: variant.oferta_id ?? undefined,
        variant_identity_value: variant.variant_value ?? null,
        variant_identity_sku: variant.sku ?? null,
        offer_resolution: variant.offer_resolution ?? null,
        sku_variante: variantSku ?? undefined,
        clave_variante: variantSku ?? undefined,
        color_nombre: normalizedVariantLabel ?? "Color por confirmar",
        variant_reference: variantReference,
        variantLabelKnown: Boolean(normalizedVariantLabel),
        stock_total: stock,
        agregable_a_propuesta:
          stock > 0 &&
          typeof variant.stock_status === "string" &&
          ["available", "disponible"].includes(variant.stock_status.trim().toLowerCase()),
        imagen_url: imageCandidates[0],
        imageCandidates,
        disponibilidad: variant.stock_status ?? "consultar",
        minimum_quantity: minimumQuantity,
        material: variant.material ?? undefined,
      };
    });
  if (variants.length === 0) return null;

  const defaultProductId = projectedDefaultProductId ?? variants[0].producto_b2b_id ?? fallbackProductId;
  if (!defaultProductId) return null;

  const canonicalName = normalizeProductCommercialName(row.canonical_model_name) ?? undefined;
  const representativeImages = approvedProjectionImageUrls(row.representative_image);
  const modelSharedImages = approvedProjectionImageUrls(row.representative_image, ["MODEL_MASTER", "MASTER"]);
  return {
    product: {
      id: defaultProductId,
      id_interno: row.model_key ?? defaultProductId,
      sku_base: row.selected_variant_sku ?? variants[0].sku_variante ?? null,
      categoria_principal: null,
      datos_generales: {
        nombre: canonicalName,
        modelo_comercial: canonicalName,
        clave_producto: row.selected_variant_sku ?? undefined,
        agregable_a_propuesta: true,
      },
      variantes: variants,
      imagenes: representativeImages,
      modelSharedImages,
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    },
    variantProductIds: variants.map((variant) => variant.producto_b2b_id),
  };
};

const QUICK_QUANTITIES = [100, 250, 500, 1000];

const quickQuantitiesForMinimum = (minimumQuantity: number | null): number[] => {
  const normalizedMinimum = normalizePositiveInteger(minimumQuantity);
  if (!normalizedMinimum) return [...QUICK_QUANTITIES];

  const validPresets = QUICK_QUANTITIES.filter((quickQuantity) => quickQuantity >= normalizedMinimum);
  return validPresets.includes(normalizedMinimum) ? validPresets : [normalizedMinimum, ...validPresets];
};

const PUBLIC_PERSONALIZATION_OPTIONS: Array<{
  key: "none" | "advisor_review";
  label: string;
  message: string;
}> = [
  {
    key: "none",
    label: "Sin personalización",
    message: "Cotizaremos el producto sin impresión ni grabado.",
  },
  {
    key: "advisor_review",
    label: "Con mi logo",
    message: "El asesor confirmará la técnica, viabilidad y costo según el producto y tu logo.",
  },
];

const PERSONALIZATION_STATUS_META: Record<string, { label: string; className: string }> = {
  allowed: {
    label: "Disponible",
    className: "bg-success/10 text-success border-success/20",
  },
  recommended_economy: {
    label: "Opción económica",
    className: "bg-primary/10 text-primary border-primary/20",
  },
  allowed_with_validation: {
    label: "Con validación",
    className: "bg-primary/10 text-primary border-primary/20",
  },
  manual_review: {
    label: "Revisión técnica",
    className: "bg-amber-500/10 text-amber-700 border-amber-500/20",
  },
  not_recommended: {
    label: "No recomendado",
    className: "bg-destructive/10 text-destructive border-destructive/20",
  },
};

export default function ProductDetailView({ productId, modelKey, variantSku, onBack, onAddToQuote }: ProductDetailViewProps) {
  const [product, setProduct] = useState<ProductoB2B | null>(null);
  const [resolvedOffer, setResolvedOffer] = useState<{ key: string; id?: string } | null>(null);
  const [projectedSpecs, setProjectedSpecs] = useState<{ id: string; value: unknown } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedColorIndex, setSelectedColorIndex] = useState(0);
  const [variantProductIds, setVariantProductIds] = useState<string[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(100);
  const [priceQuote, setPriceQuote] = useState<PublicPriceQuote | null>(null);
  const [priceQuoteKey, setPriceQuoteKey] = useState<string | null>(null);
  const [priceLoading, setPriceLoading] = useState(false);
  const [priceError, setPriceError] = useState(false);
  const [priceReloadToken, setPriceReloadToken] = useState(0);
  const priceRequestRef = useRef(0);
  const [selectedPersonalization, setSelectedPersonalization] = useState<"none" | "advisor_review">("none");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [failedGalleryImageUrls, setFailedGalleryImageUrls] = useState<Set<string>>(new Set());


  useEffect(() => {
    let active = true;
    async function fetchProduct() {
      if (!productId) {
        setProduct(null);
        setPriceQuote(null);
        setPriceQuoteKey(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setProduct(null);
      setVariantProductIds([]);
      setPriceQuote(null);
      setPriceQuoteKey(null);
      setPriceError(false);
      setPriceLoading(false);

      if (modelKey) {
        const requestedSku = variantSku?.trim() || null;
        const { data: modelData, error: modelError } = await supabase.rpc("get_model_projection_detail_v1", {
          p_model_key: modelKey,
          p_variant_sku: requestedSku,
        });
        if (!active) return;
        const modelRow = Array.isArray(modelData) ? (modelData[0] as CatalogModelProjectionRow | undefined) : undefined;
        const projected = !modelError && modelRow ? modelProjectionToProduct(modelRow, productId) : null;
        if (projected && modelRow) {
          const initialIndex = findProjectedVariantIndex(
            projected.product.variantes ?? [],
            requestedSku,
            modelRow.selected_variant_sku,
            modelRow.default_producto_b2b_id,
          );
          if (initialIndex >= 0) {
            setProduct(projected.product);
            setVariantProductIds(projected.variantProductIds);
            setSelectedColorIndex(initialIndex);
            setSelectedImageIndex(0);
            setQuantity(initialQuantityForMinimum(projected.product.variantes?.[initialIndex]?.minimum_quantity));
            setLoading(false);
            return;
          }
        }
        // A stale or invalid requested variant must not silently open another offer.
        if (requestedSku) {
          setLoading(false);
          return;
        }
      }

      const { data, error } = await supabase
        .from("productos_publicos")
        .select(
          "id,id_interno,sku_base,categoria_principal,datos_generales,variantes,imagenes,motor_de_personalizacion,activo,updated_at",
        )
        .eq("id", productId)
        .maybeSingle();

      if (!active) return;
      if (!error && data) {
        let legacyProduct = data as unknown as ProductoB2B;
        const { data: variantContextData, error: variantContextError } = await supabase.rpc(
          "get_public_product_variant_context_v1",
          { p_producto_b2b_id: legacyProduct.id },
        );
        if (!active) return;
        if (!variantContextError && Array.isArray(variantContextData)) {
          legacyProduct = enrichLegacyProductWithVariantContext(
            legacyProduct,
            variantContextData as PublicProductVariantContext[],
          );
        }
        setProduct(legacyProduct);
        setVariantProductIds((legacyProduct.variantes ?? []).map(() => legacyProduct.id));
        setSelectedColorIndex(0);
        setSelectedImageIndex(0);
        setQuantity(initialQuantityForMinimum(legacyProduct.variantes?.[0]?.minimum_quantity));
      }

      setLoading(false);
    }

    void fetchProduct();
    return () => { active = false; };
  }, [modelKey, productId, variantSku]);




  const formatMoney = (value: number) =>
    value.toLocaleString("es-MX", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const getPersonalizationRule = (key: "none" | "advisor_review"): PersonalizationOptionRule =>
    PUBLIC_PERSONALIZATION_RULES[key];

  const getPersonalizationStatus = (status?: string) =>
    PERSONALIZATION_STATUS_META[status || "allowed"] ?? {
      label: "Revisión",
      className: "bg-muted text-muted-foreground border-border",
    };

  const currentVariantProductId = variantProductIds[selectedColorIndex] ?? product?.id ?? null;
  const publicVariantData = projectedSpecs?.id === currentVariantProductId ? projectedSpecs.value : null;
  const productName = modelKey
    ? resolveProjectedCommercialName(
        product?.datos_generales?.modelo_comercial,
        publicVariantData,
        [modelKey, product?.sku_base],
      ) ?? "Producto"
    : product?.datos_generales?.modelo_comercial?.trim() ||
      product?.datos_generales?.nombre?.trim() ||
      product?.id_interno ||
      "";

  const productDesc = product?.datos_generales?.descripcion?.trim() || "";
  const productBaseClave = (product?.datos_generales?.clave_producto?.trim() || product?.sku_base?.trim() || "").trim();
  const deliveryEstimate = "Fecha por confirmar";
  const deliveryNote =
    "La fecha se confirma en la cotización según cantidad, disponibilidad y personalización.";
  const personalizationText =
    product?.datos_generales?.personalizacion_publica ||
    "Nuestro equipo definirá la técnica adecuada según material, logo y cantidad.";
  const priceNote =
    product?.datos_generales?.precio_nota || "Precio antes de IVA e impresión. Sujeto a validación comercial.";

  const personalizationCapabilities = product?.datos_generales?.personalizacion_capacidades;
  const selectedPersonalizationRule = getPersonalizationRule(selectedPersonalization);
  const selectedPersonalizationStatus = getPersonalizationStatus(selectedPersonalizationRule.status);
  const requiresTechnicalReview = selectedPersonalization === "advisor_review";

  type ProductColorWithImages = ProductColor & {
    imageCandidates: string[];
    skuScope?: string;
    minimumQuantity?: number;
  };
  const colors: ProductColorWithImages[] = (product?.variantes ?? []).map((v, i) => {
    const normalizedColorName = normalizePublicColorLabel(v.color_nombre);
    const colorName = normalizedColorName ?? "Color por confirmar";
    return {
      id: `c${i}`,
      name: colorName,
      hex: v.color_hex ?? "#94a3b8",
      stock: Number(v.stock_total ?? 0),
      imgAlt: `${productName} ${colorName}`.trim(),
      imageUrl: v.imagen_url,
      imageCandidates: v.imageCandidates ?? (v.imagen_url ? [v.imagen_url] : []),
      agregableToProposal: Boolean(v.agregable_a_propuesta ?? Number(v.stock_total ?? 0) > 0),
      disponibilidad: v.disponibilidad,
      material: v.material,
      claveVariante: v.clave_variante ?? v.sku_variante,
      variantLabelKnown: Boolean(normalizedColorName),
      skuScope: v.sku_scope,
      minimumQuantity: normalizePositiveInteger(v.minimum_quantity),
    };
  });

  const currentColor: ProductColorWithImages = colors[selectedColorIndex] ?? {
    id: "c0",
    name: "Color por confirmar",
    hex: "#94a3b8",
    stock: 0,
    imgAlt: productName,
    agregableToProposal: false,
    imageCandidates: [],
  };
  const variantReferences = (product?.variantes ?? []).map((variant) => {
    if (normalizePublicColorLabel(variant.color_nombre)) return null;
    return normalizePublicVariantReference(variant.variant_reference);
  });
  const currentVariantReference = variantReferences[selectedColorIndex];
  const selectedVariant = product?.variantes?.[selectedColorIndex];
  const directOfferId = normalizeVariantOfferId(selectedVariant?.oferta_id);
  const sameProductVariantCount = (product?.variantes ?? []).filter(
    (variant) => (variant.producto_b2b_id ?? product?.id) === currentVariantProductId,
  ).length;
  const needsOfferLookup = selectedVariant?.offer_resolution === "exact_offer_resolved" && !directOfferId;
  const offerLookupKey = JSON.stringify([
    modelKey, currentVariantProductId, selectedColorIndex, selectedVariant?.offer_resolution, selectedVariant?.variant_identity_value,
    selectedVariant?.variant_identity_sku,
  ]);
  const identityRequired = Boolean(
    selectedVariant?.oferta_id || needsOfferLookup || sameProductVariantCount > 1 ||
    (!modelKey && selectedVariant),
  );
  const currentOfferId = directOfferId ?? (resolvedOffer?.key === offerLookupKey ? resolvedOffer.id : undefined);

  useEffect(() => {
    if (!needsOfferLookup || !currentVariantProductId) return;
    let active = true;
    supabase.rpc("get_public_model_variant_offer_identity_v1", {
      p_model_key: modelKey ?? "",
      p_producto_b2b_id: currentVariantProductId,
      p_variant_sku: selectedVariant?.variant_identity_sku ?? null,
      p_variant_value: selectedVariant?.variant_identity_value ?? null,
    }).then(({ data, error }) => {
      if (active) setResolvedOffer({ key: offerLookupKey, id: error ? undefined : resolveSingleVariantOfferId(data) });
    }, () => { if (active) setResolvedOffer({ key: offerLookupKey }); });
    return () => { active = false; };
  }, [needsOfferLookup, currentVariantProductId, offerLookupKey, sameProductVariantCount,
      selectedVariant?.variant_identity_value, selectedVariant?.variant_identity_sku, modelKey]);
  const productClave = (currentColor.claveVariante?.trim() || productBaseClave).trim();

  useEffect(() => {
    let active = true;
    setProjectedSpecs(null);
    if (!modelKey || !currentVariantProductId) return () => { active = false; };
    supabase.from("productos_publicos").select("id,datos_generales")
      .eq("id", currentVariantProductId).maybeSingle()
      .then(({ data, error }) => {
        if (active && !error && data?.id) setProjectedSpecs({ id: data.id, value: data.datos_generales });
      });
    return () => { active = false; };
  }, [modelKey, currentVariantProductId]);

  const specifications = publicProductSpecifications(
    modelKey
      ? (projectedSpecs?.id === currentVariantProductId ? projectedSpecs.value : null)
      : product?.datos_generales,
  );
  const currentVariantImages = normalizeProductImages(currentColor.imageCandidates);
  const sameProductImages =
    currentVariantProductId && currentVariantProductId === product?.id
      ? normalizeProductImages(product?.imagenes)
      : [];
  const trustedImageCandidates = getProductTrustedImageCandidates({
    selectedVariantImages: currentVariantImages,
    sameProductImages,
  });
  const galleryImages = getProductGalleryImages({
    selectedVariantImages: currentVariantImages,
    sameProductImages,
    sharedModelImages: product?.modelSharedImages ?? [],
  });
  const gallerySignature = galleryImages.join("\u0000");
  const visibleGalleryImages = getVisibleGalleryImages(galleryImages, failedGalleryImageUrls);
  const safeSelectedIndex =
    galleryImages.length > 0
      ? Math.min(Math.max(0, selectedImageIndex), galleryImages.length - 1)
      : 0;
  const mainImageFallbackList = getProductMainImageFallbackCandidates({
    trustedImages: trustedImageCandidates,
    galleryImages,
    selectedIndex: safeSelectedIndex,
    failedUrls: failedGalleryImageUrls,
  });

  useEffect(() => {
    setFailedGalleryImageUrls(new Set());
  }, [gallerySignature]);

  const markGalleryImageFailed = (url: string) => {
    setFailedGalleryImageUrls((failed) => {
      if (failed.has(url)) return failed;
      const next = new Set(failed);
      next.add(url);
      return next;
    });
  };

  const handleMainImageResolved = (url: string) => {
    const resolvedIndex = findGalleryImageIndex(galleryImages, url);
    if (resolvedIndex >= 0 && resolvedIndex !== selectedImageIndex) {
      setSelectedImageIndex(resolvedIndex);
    }
  };

  const material = currentColor.material?.trim() || "Por confirmar con asesor";
  const productMaterial = publicProductMaterial(modelKey ? publicVariantData : product?.datos_generales);
  const displayedMaterial = currentColor.material?.trim() || productMaterial || material;
  const availableStock = Number(currentColor.stock ?? 0);
  const observedStockStatus = currentColor.disponibilidad?.trim().toLowerCase();
  const stockStatusIsObserved = ["available", "disponible"].includes(observedStockStatus ?? "");
  const productAllowsProposal = Boolean(product?.datos_generales?.agregable_a_propuesta ?? true);
  const canAddToProposal = productAllowsProposal && Boolean(currentColor.agregableToProposal) && availableStock > 0;
  const allVariantsOutOfStock =
    colors.length === 0 || colors.every((c) => !c.agregableToProposal || Number(c.stock ?? 0) <= 0);
  const currentVariantOutOfStock = availableStock <= 0 || !currentColor.agregableToProposal;
  // Precio autoritativo del servidor (debounce + protección contra respuestas viejas).
  useEffect(() => {
    if (!currentVariantProductId) return;
    if (!isValidQuoteQuantity(quantity)) {
      setPriceQuote(null);
      setPriceError(false);
      setPriceLoading(false);
      return;
    }

    const requestSeq = priceRequestRef.current + 1;
    priceRequestRef.current = requestSeq;
    const requestKey = `${currentVariantProductId}:${selectedColorIndex}:${quantity}`;
    setPriceQuote(null);
    setPriceQuoteKey(null);
    setPriceLoading(true);
    setPriceError(false);

    let cancelled = false;
    const timer = setTimeout(() => {
      fetchPublicProductPriceQuote(currentVariantProductId, quantity)
        .then((quote) => {
          if (cancelled || priceRequestRef.current !== requestSeq) return;
          setPriceQuote(quote);
          setPriceQuoteKey(requestKey);
          setPriceLoading(false);
        })
        .catch(() => {
          if (cancelled || priceRequestRef.current !== requestSeq) return;
          setPriceQuote(null);
          setPriceQuoteKey(null);
          setPriceError(true);
          setPriceLoading(false);
        });
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [currentVariantProductId, selectedColorIndex, quantity, priceReloadToken]);

  const priceRequestKey = currentVariantProductId
    ? `${currentVariantProductId}:${selectedColorIndex}:${quantity}`
    : null;
  const activePriceQuote = priceRequestKey !== null && priceQuoteKey === priceRequestKey ? priceQuote : null;
  const priceStatus = activePriceQuote?.status ?? null;
  const unitPrice = activePriceQuote?.unitPriceBeforeTaxMxn ?? null;
  const estimatedTotal = estimatedLineTotal(activePriceQuote, quantity);
  const priceBlocked = priceStatus === "below_minimum" || priceStatus === "unavailable";
  const priceReady =
    (priceStatus === "priced" || priceStatus === "request_quote") &&
    activePriceQuote?.requestedQuantity === quantity &&
    activePriceQuote.isValidQuantity === true;
  const minimumQuantity = activePriceQuote?.minimumQuantity ?? currentColor.minimumQuantity ?? null;
  const quickQuantities = quickQuantitiesForMinimum(minimumQuantity);

  useEffect(() => {
    if (priceStatus !== "below_minimum" || !minimumQuantity || quantity >= minimumQuantity) return;
    setQuantity(minimumQuantityForCorrection(minimumQuantity));
  }, [minimumQuantity, priceStatus, quantity]);

  const ctaLabel: string = !productAllowsProposal
    ? "Consultar por WhatsApp"
    : allVariantsOutOfStock
      ? "Sin stock disponible"
      : currentVariantOutOfStock && !allVariantsOutOfStock
        ? "Elige un color disponible"
        : priceLoading
          ? "Consultando precio..."
          : priceError
            ? "Reintenta la consulta de precio"
            : priceStatus === "unavailable"
              ? "No disponible para cotización"
              : priceStatus === "below_minimum"
                ? "Ajusta la cantidad mínima"
                : identityRequired && !currentOfferId
                  ? "Variante por confirmar"
                : canAddToProposal && priceReady
                  ? "Agregar a mi solicitud"
                  : "Consultar disponibilidad";
  const hasReportedStock = stockStatusIsObserved && Number.isFinite(availableStock) && availableStock > 0;
  const stockLabel = hasReportedStock
    ? `Stock observado: ${availableStock.toLocaleString("es-MX")} piezas`
    : "Disponibilidad por confirmar";
  const canSubmitSelection = canAddToProposal && priceReady && !priceLoading && !priceError && !priceBlocked &&
    (!identityRequired || Boolean(currentOfferId));
  const canRetryPrice = canAddToProposal && priceError;

  useEffect(() => {
    setSelectedImageIndex(0);
  }, [selectedColorIndex]);

  useEffect(() => {
    if (!product) return;

    setSelectedPersonalization("none");
  }, [product]);

  const setSafeQuantity = (value: number) => {
    const normalizedValue = Number.isFinite(value) ? value : 1;
    setQuantity(Math.max(1, Math.min(Math.trunc(normalizedValue), 1_000_000)));
  };

  const setQuickQuantity = (value: number) => {
    setSafeQuantity(minimumQuantity && value < minimumQuantity ? minimumQuantityForCorrection(minimumQuantity) : value);
  };

  const handleVariantChange = (nextIndex: number) => {
    setSelectedColorIndex(nextIndex);
    const nextMinimum = colors[nextIndex]?.minimumQuantity;
    if (nextMinimum && quantity < nextMinimum) {
      setSafeQuantity(minimumQuantityForCorrection(nextMinimum));
    }
  };

  const handleQuantityInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = Number.parseInt(e.target.value, 10);
    setSafeQuantity(Number.isNaN(nextValue) ? 1 : nextValue);
  };

  const increaseQuantity = () => setSafeQuantity(quantity + 1);
  const decreaseQuantity = () => setSafeQuantity(quantity - 1);

  const handlePrimaryAction = () => {
    if (!productAllowsProposal) {
      handleWhatsAppConsult();
      return;
    }
    if (canRetryPrice) {
      setPriceReloadToken((token) => token + 1);
      return;
    }
    handleAddToProposal();
  };

  const handleAddToProposal = () => {
    if (!product || !canSubmitSelection) return;

    const quoteItem: NewQuoteSelectionItem = {
      productId: currentVariantProductId ?? product.id,
      name: productName,
      sku: productClave,
      claveProducto: productClave,
      modeloComercial: productName,
      descripcionComercial: productDesc || undefined,
      color: currentColor,
      variantReference: currentVariantReference ?? undefined,
      variantOfferId: currentOfferId,
      variantIdentityRequired: identityRequired,
      quantity,
      logoFormat: selectedPersonalization,
      personalizacionSolicitadaCliente: {
        tipo: selectedPersonalization,
        label: selectedPersonalizationRule.label,
        status: selectedPersonalizationRule.status,
        message: selectedPersonalizationRule.message,
        requiereRevision: requiresTechnicalReview,
      },
      personalizacionSugeridaEconomica: null,
      requiereRevisionTecnica: requiresTechnicalReview,
      personalizationCompatibilityNote: selectedPersonalizationRule.message,
      // Última estimación autoritativa conocida; el servidor recalcula al enviar.
      pricing: activePriceQuote,
      hasVirtualSample: false,
      imageUrl: trustedImageCandidates.find((url) => !failedGalleryImageUrls.has(url)),
      entregaEstimada: deliveryEstimate,
      personalizacionPublica: personalizationText,
      material,
    };

    onAddToQuote(quoteItem);
  };

  const handleWhatsAppConsult = () => {
    const message = `Hola, quiero consultar disponibilidad y propuesta para este producto:\n\nClave: ${
      productClave || "Por confirmar"
    }\nModelo: ${productName}\nColor: ${currentColor.name}\nCantidad estimada: ${quantity.toLocaleString(
      "es-MX",
    )} piezas\nPersonalización solicitada: ${selectedPersonalizationRule.label}\n\nQuedo atento a su asesoría.`;

    window.open(`https://wa.me/5215530311686?text=${encodeURIComponent(message)}`, "_blank");
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-muted-foreground gap-3">
        <Loader2 size={40} className="animate-spin text-primary" />
        <p className="font-medium">Cargando producto...</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="text-center py-32 text-muted-foreground">
        <p>Producto no encontrado.</p>
        <button onClick={onBack} className="mt-4 text-primary underline">
          Volver al catálogo
        </button>
      </div>
    );
  }

  return (
    <div className="pb-20 bg-surface">
      <div className="sticky top-[var(--nav-height)] z-30 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 border-b border-border py-3">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-muted-foreground hover:text-primary transition font-medium text-label"
          >
            <ChevronLeft size={16} /> Volver al Catálogo
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="lg:grid lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5 mb-10 lg:mb-0">
            <div className="sticky top-28">
              <div className="w-full aspect-square rounded-3xl border border-border flex items-center justify-center mb-4 relative overflow-hidden bg-white shadow-sm">
                <div
                  className={`absolute top-4 left-4 px-3 py-1.5 rounded-lg text-caption font-bold shadow-sm border flex items-center gap-1.5 z-20 ${
                    canAddToProposal
                      ? "bg-success/10 text-success border-success/20"
                      : "bg-destructive/10 text-destructive border-destructive/20"
                  }`}
                >
                  <div
                    className={`w-2 h-2 rounded-full ${canAddToProposal ? "bg-success animate-pulse" : "bg-destructive"}`}
                  />
                  {stockLabel}
                </div>

                {galleryImages.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label={`Ampliar imagen de ${productName}`}
                    className="w-full h-full flex items-center justify-center cursor-zoom-in group/main"
                  >
                    <SafeProductImage
                      images={mainImageFallbackList}
                      alt={productName}
                      loading="eager"
                      fetchPriority="high"
                      imgClassName="max-w-[82%] max-h-[82%] object-contain z-0 transition-transform duration-300 group-hover/main:scale-[1.02]"
                      placeholderClassName="w-full h-full flex items-center justify-center"
                      placeholderSize={180}
                      onCandidateError={markGalleryImageFailed}
                      onResolvedImageChange={handleMainImageResolved}
                    />
                    <span className="absolute bottom-3 right-3 bg-foreground/70 text-background rounded-full p-2 opacity-0 group-hover/main:opacity-100 transition-opacity z-10">
                      <ZoomIn size={16} />
                    </span>
                  </button>
                ) : (
                  <SafeProductImage
                    images={[]}
                    alt={productName}
                    loading="eager"
                    fetchPriority="high"
                    placeholderClassName="w-full h-full flex items-center justify-center"
                    placeholderSize={180}
                  />
                )}
              </div>

              {visibleGalleryImages.length > 1 && (
                <div className="grid grid-cols-5 gap-3">
                  {visibleGalleryImages.slice(0, 10).map(({ url: imageUrl, index: galleryIndex }, visibleIndex) => (
                    <button
                      key={`${imageUrl}-${galleryIndex}`}
                      type="button"
                      onClick={() => setSelectedImageIndex(galleryIndex)}
                      aria-label={`Ver imagen ${visibleIndex + 1} de ${visibleGalleryImages.length}`}
                      aria-current={safeSelectedIndex === galleryIndex ? "true" : undefined}
                      className={`aspect-square rounded-xl border overflow-hidden bg-white transition ${
                        safeSelectedIndex === galleryIndex
                          ? "border-primary ring-2 ring-primary/20"
                          : "border-border hover:border-primary/40"
                      }`}
                    >
                      <SafeProductImage
                        images={[imageUrl]}
                        alt={`${productName} ${visibleIndex + 1}`}
                        loading="lazy"
                        imgClassName="w-full h-full object-contain p-1"
                        placeholderClassName="w-full h-full flex items-center justify-center"
                        placeholderSize={24}
                        onCandidateError={markGalleryImageFailed}
                      />
                    </button>
                  ))}
                </div>
              )}

              <ProductImageLightbox
                open={lightboxOpen}
                onOpenChange={setLightboxOpen}
                images={visibleGalleryImages.map(({ url }) => url)}
                initialIndex={Math.max(
                  0,
                  visibleGalleryImages.findIndex(({ index }) => index === safeSelectedIndex),
                )}
                alt={productName}
              />
            </div>
          </div>


          <div className="lg:col-span-7 flex flex-col gap-6">
            <section className="bg-card rounded-3xl border border-border shadow-sm p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                {productClave ? (
                  <span className="bg-primary/10 text-primary px-3 py-1.5 rounded-full text-caption font-bold">
                    Clave: {productClave}
                  </span>
                ) : null}
                {product?.categoria_principal ? (
                  <span className="bg-secondary text-secondary-foreground px-3 py-1.5 rounded-full text-caption font-bold">
                    {product.categoria_principal}
                  </span>
                ) : null}
              </div>

              <h1 className="text-page-title text-foreground mb-4">{productName}</h1>

              {productDesc ? (
                <p className="text-muted-foreground text-base sm:text-lg leading-relaxed mb-6">{normalizePublicProductDescription(productDesc)}</p>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-surface rounded-2xl p-4 border border-border" aria-live="polite">
                  <p className="text-caption text-muted-foreground font-semibold mb-1">Precio unitario</p>
                  <p className="text-2xl font-black text-success">
                    {priceLoading
                      ? "Consultando..."
                      : priceStatus === "priced" && unitPrice !== null
                        ? `$${formatMoney(unitPrice)}`
                        : priceStatus === "unavailable"
                          ? "No disponible"
                          : priceStatus === "below_minimum"
                            ? minimumQuantity
                              ? `Cantidad mínima: ${minimumQuantity.toLocaleString("es-MX")}`
                              : "Cantidad mínima por confirmar"
                          : "Por confirmar"}
                  </p>
                  <p className="text-caption text-muted-foreground mt-1">
                    {activePriceQuote?.currency ?? "MXN"} · antes de IVA e impresión
                  </p>
                </div>
                <div className="bg-surface rounded-2xl p-4 border border-border">
                  <p className="text-caption text-muted-foreground font-semibold mb-1">Disponibilidad</p>
                  <p className="text-lg font-black text-foreground">{stockLabel}</p>
                  <p className="text-caption text-muted-foreground mt-1">Stock sujeto a confirmación</p>
                </div>
                <div className="bg-surface rounded-2xl p-4 border border-border">
                  <p className="text-caption text-muted-foreground font-semibold mb-1">Entrega estimada</p>
                  <p className="text-lg font-black text-foreground">Fecha por confirmar</p>
                  <p className="text-caption text-muted-foreground mt-1">Después de aprobación de arte</p>
                </div>
              </div>
            </section>

            {colors.length > 0 && (
              <section className="bg-card rounded-3xl border border-border shadow-sm p-6">
                <h2 className="text-card-title text-foreground mb-4 flex items-center gap-2">
                  <Palette size={18} className="text-primary" /> Selecciona color / variante
                </h2>
                <div className="flex flex-col gap-3">
                  <label htmlFor="product-variant" className="sr-only">
                    Color o variante
                  </label>
                  <select
                    id="product-variant"
                    value={selectedColorIndex}
                    onChange={(event) => handleVariantChange(Number(event.target.value))}
                    className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-foreground font-semibold focus:ring-2 focus:ring-primary outline-none"
                  >
                    {colors.map((color, idx) => (
                      <option key={color.id} value={idx}>
                        {color.name}
                        {variantReferences[idx] ? ` · Referencia de variante ${variantReferences[idx]}` : ""}
                        {color.claveVariante && color.skuScope !== "PRODUCT" ? ` · ${color.claveVariante}` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-label">
                    <span className="font-semibold text-foreground">
                      Seleccionado: {currentColor.name}
                      {currentVariantReference ? ` · Referencia de variante ${currentVariantReference}` : ""}
                    </span>
                    <span className="text-muted-foreground">
                      {currentColor.claveVariante
                        ? `${currentColor.skuScope === "PRODUCT" ? "SKU de producto" : "SKU"}: ${currentColor.claveVariante}`
                        : "SKU por confirmar"}
                    </span>
                    <span className="w-full text-caption text-muted-foreground">
                      {stockStatusIsObserved && currentColor.stock > 0
                        ? `Stock observado: ${currentColor.stock.toLocaleString("es-MX")} piezas`
                        : "Disponibilidad por confirmar"}
                    </span>
                  </div>
                </div>
              </section>
            )}

            <section className="bg-card rounded-3xl border border-border shadow-sm p-6">
              <h2 className="text-card-title text-foreground mb-2 flex items-center gap-2">
                <ShieldCheck size={18} className="text-primary" /> Personalización deseada
              </h2>
              <p className="text-muted-foreground leading-relaxed mb-5">{personalizationText}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PUBLIC_PERSONALIZATION_OPTIONS.map((option) => {
                  const rule = getPersonalizationRule(option.key);
                  const statusMeta = getPersonalizationStatus(rule.status);
                  const selected = selectedPersonalization === option.key;

                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setSelectedPersonalization(option.key)}
                      className={`text-left rounded-2xl border p-4 transition-all ${
                        selected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/10"
                          : "border-border bg-surface hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-foreground">{option.label}</p>
                          {option.message ? (
                            <p className="text-caption text-muted-foreground mt-1 leading-relaxed">{option.message}</p>
                          ) : null}
                        </div>
                        {selected && <CheckCircle2 size={18} className="text-primary shrink-0 mt-0.5" />}
                      </div>
                      {rule.status ? (
                        <span
                          className={`inline-flex mt-3 rounded-full border px-2.5 py-1 text-caption font-bold ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className={`mt-5 rounded-2xl border p-4 ${selectedPersonalizationStatus.className}`}>
                <p className="text-label font-bold">Selección actual: {selectedPersonalizationRule.label}</p>
                <p className="text-label mt-1">
                  {selectedPersonalizationRule.message ||
                    "Nuestro equipo validará técnica, área de impresión, material, cantidad y viabilidad del arte."}
                </p>
              </div>

              <div className="mt-4 bg-primary/5 border border-primary/20 rounded-2xl p-4 flex gap-3">
                <Info size={18} className="text-primary shrink-0 mt-0.5" />
                <p className="text-label text-foreground">
                  No necesitas subir logo aquí. Tu asesor validará arte, material, área, colores, cantidad y viabilidad.
                  {personalizationCapabilities?.restriction_note
                    ? ` ${personalizationCapabilities.restriction_note}`
                    : ""}
                </p>
              </div>
            </section>

            <section className="bg-card rounded-3xl border border-border shadow-sm p-6">
              <h2 className="text-card-title text-foreground mb-4 flex items-center gap-2">
                <Clock size={18} className="text-primary" /> Entrega estimada
              </h2>
              <p className="font-semibold text-foreground">{deliveryEstimate}</p>
              <p className="text-label text-muted-foreground mt-2">{deliveryNote}</p>
            </section>

            <section className="bg-dark-section p-6 rounded-3xl shadow-xl border border-dark-section text-dark-section-foreground">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-label text-dark-section-foreground/60 mb-2">Cantidad para cotizar</label>

                  <div className="bg-dark-section/80 rounded-xl p-2 flex items-center justify-between border border-dark-section-foreground/10 w-full mb-3">
                    <button
                      type="button"
                      onClick={decreaseQuantity}
                      className="p-3 hover:bg-dark-section-foreground/10 rounded-lg text-dark-section-foreground/60 hover:text-dark-section-foreground transition-colors"
                    >
                      <Minus size={18} />
                    </button>
                    <input
                      type="number"
                      min={minimumQuantity ?? 1}
                      max={1_000_000}
                      inputMode="numeric"
                      value={quantity}
                      onChange={handleQuantityInputChange}
                      aria-label="Cantidad para cotizar"
                      className="w-28 bg-transparent text-center font-black text-2xl tracking-tight text-dark-section-foreground outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      onClick={increaseQuantity}
                      className="p-3 hover:bg-dark-section-foreground/10 rounded-lg text-dark-section-foreground/60 hover:text-dark-section-foreground transition-colors"
                    >
                      <Plus size={18} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {quickQuantities.map((quickQty) => (
                      <button
                        key={quickQty}
                        type="button"
                        onClick={() => setQuickQuantity(quickQty)}
                        className={`rounded-lg border px-2 py-2 text-caption font-bold transition ${
                          quantity === quickQty
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-dark-section-foreground/10 text-dark-section-foreground/70 hover:bg-dark-section-foreground/10"
                        }`}
                      >
                        {quickQty.toLocaleString("es-MX")}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-caption text-dark-section-foreground/60" aria-live="polite">
                    {minimumQuantity
                      ? `Cantidad mínima: ${minimumQuantity.toLocaleString("es-MX")} piezas`
                      : "Cantidad mínima por confirmar"}
                  </p>
                </div>

                <div className="lg:border-l lg:border-dark-section-foreground/10 lg:pl-6">
                  <p className="text-label text-dark-section-foreground/60 mb-1">Precio unitario para esta cantidad</p>
                  <div aria-live="polite" aria-atomic="true">
                    {priceLoading ? (
                      <p className="flex items-center gap-2 text-dark-section-foreground/70 text-label py-3">
                        <Loader2 size={18} className="animate-spin text-primary" /> Consultando precio...
                      </p>
                    ) : priceError ? (
                      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3">
                        <p className="text-label font-bold text-destructive">No pudimos obtener el precio.</p>
                        <button
                          type="button"
                          onClick={() => setPriceReloadToken((token) => token + 1)}
                          className="mt-2 text-caption font-bold text-dark-section-foreground underline underline-offset-4"
                        >
                          Reintentar
                        </button>
                      </div>
                    ) : priceStatus === "priced" && unitPrice !== null ? (
                      <>
                        <div className="flex items-end gap-2">
                          <span className="text-4xl font-black text-success">${formatMoney(unitPrice)}</span>
                          <span className="text-label text-dark-section-foreground/60 mb-1.5">
                            {activePriceQuote?.currency ?? "MXN"} · antes de IVA e impresión
                          </span>
                        </div>
                        <div className="mt-4 pt-4 border-t border-dark-section-foreground/10">
                          <p className="text-caption text-dark-section-foreground/50 mb-1">Subtotal estimado</p>
                          <p className="text-2xl font-black text-dark-section-foreground">
                            {estimatedTotal !== null ? `$${formatMoney(estimatedTotal)} ${activePriceQuote?.currency ?? "MXN"}` : "Por confirmar"}
                          </p>
                          <p className="text-caption text-dark-section-foreground/50 mt-1">
                            Estimación antes de IVA e impresión. Se recalculará al enviar.
                          </p>
                        </div>
                      </>
                    ) : priceStatus === "request_quote" ? (
                      <div className="rounded-xl border border-primary/30 bg-primary/10 p-3">
                        <p className="text-lg font-black text-dark-section-foreground">Precio por confirmar</p>
                        <p className="text-caption text-dark-section-foreground/60 mt-1">
                          Puedes agregarlo a la solicitud; tu asesor confirmará el precio.
                        </p>
                      </div>
                    ) : priceStatus === "below_minimum" ? (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                        <p className="text-label font-bold text-dark-section-foreground">
                          Cantidad mínima: {minimumQuantity ? minimumQuantity.toLocaleString("es-MX") : "mayor"}{" "}
                          piezas
                        </p>
                        {minimumQuantity ? (
                          <button
                            type="button"
                            onClick={() => setSafeQuantity(minimumQuantity)}
                            className="mt-2 text-caption font-bold text-primary underline underline-offset-4"
                          >
                            Ajustar a la cantidad mínima
                          </button>
                        ) : null}
                      </div>
                    ) : priceStatus === "unavailable" ? (
                      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3">
                        <p className="text-label font-bold text-destructive">No disponible para cotización</p>
                      </div>
                    ) : (
                      <p className="text-label text-dark-section-foreground/60 py-3">Indica una cantidad para consultar el precio.</p>
                    )}
                  </div>

                  <p className="text-caption text-dark-section-foreground/50 mt-3">{priceNote}</p>
                </div>
              </div>

              {identityRequired && !currentOfferId && (
                <p role="status" className="mb-3 text-label text-muted-foreground">
                  {needsOfferLookup && resolvedOffer?.key !== offerLookupKey
                    ? "Confirmando la identidad de la variante..."
                    : "No pudimos identificar esta variante. Elige otra opción o vuelve al catálogo."}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={handlePrimaryAction}
                  disabled={productAllowsProposal && !canSubmitSelection && !canRetryPrice}
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold py-4 rounded-xl transition-all shadow-glow-primary flex justify-center items-center gap-2 text-lg hover:scale-[1.01] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                >
                  <span>{ctaLabel}</span>
                  {canSubmitSelection ? <ClipboardList size={20} aria-hidden="true" /> : null}
                </button>

                <button
                  type="button"
                  onClick={handleWhatsAppConsult}
                  className="w-full bg-success hover:bg-success/90 text-success-foreground font-bold py-4 rounded-xl transition-all flex justify-center items-center gap-2"
                >
                  Consultar por WhatsApp <MessageSquare size={20} />
                </button>
              </div>

              <p className="text-caption text-dark-section-foreground/60 text-center mt-4">
                Sin pago en línea. La propuesta formal será validada por nuestro equipo comercial.
              </p>
            </section>

            {specifications.length > 0 && (
              <section aria-label="Especificaciones del producto" className="rounded-2xl border border-border bg-card p-4">
                <h3 className="text-card-title mb-3 text-foreground">Especificaciones</h3>
                <dl className="grid gap-3 text-label sm:grid-cols-2">
                  {specifications.map(({ label, value }) => (
                    <div key={label}>
                      <dt className="font-semibold text-foreground">{label}</dt>
                      <dd className="text-muted-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-label">
              <div className="bg-card border border-border rounded-2xl p-4">
                <p className="font-bold text-foreground mb-1">Clave</p>
                <p className="text-muted-foreground">{productClave || "Por confirmar"}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4">
                <p className="font-bold text-foreground mb-1">{!currentColor.material?.trim() && productMaterial ? "Material del producto" : "Material"}</p>
                <p className="text-muted-foreground">{displayedMaterial}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4">
                <p className="font-bold text-foreground mb-1">Color seleccionado</p>
                <p className="text-muted-foreground">{currentColor.name}</p>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
