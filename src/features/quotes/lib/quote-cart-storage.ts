import { normalizeVariantOfferId } from "./variant-identity";
import { normalizePublicVariantReference } from "@/lib/product-variant-label";
import {
  PUBLIC_PERSONALIZATION_RULES,
  quoteLineKey,
  type QuoteSelectionItem,
} from "./quote-selection";

export const QUOTE_CART_STORAGE_KEY = "pe-public-quote-selection-v1";
export const MAX_QUOTE_LINES = 50;
const PRODUCT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;

const shortText = (value: unknown, limit = 160): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text && text.length <= limit && !/[\u0000-\u001f]/u.test(text) ? text : undefined;
};

// Solo URLs públicas sin credenciales, parámetros o fragmentos.
const publicImage = (value: unknown): string | undefined => {
  const image = shortText(value, 2048);
  if (!image || /[?#]/u.test(image)) return undefined;
  if (image.startsWith("/") && !image.startsWith("//")) return image;
  try {
    const url = new URL(image);
    if (typeof window !== "undefined" && url.origin === window.location.origin &&
        !url.username && !url.password) return url.pathname;
    return url.protocol === "https:" && !url.username && !url.password ? image : undefined;
  } catch {
    return undefined;
  }
};

/** Lista explícita de datos de selección. Excluye precios, contacto y observaciones. */
export function serializeQuoteCart(items: QuoteSelectionItem[]): string {
  return JSON.stringify({
    version: 1,
    items: items.slice(0, MAX_QUOTE_LINES).map((item) => ({
      productId: item.productId,
      name: shortText(item.name, 300),
      sku: shortText(item.sku),
      claveProducto: shortText(item.claveProducto),
      color: {
        id: shortText(item.color.id, 100),
        name: shortText(item.color.name),
        claveVariante: shortText(item.color.claveVariante),
      },
      variantReference: normalizePublicVariantReference(item.variantReference),
      variantOfferId: normalizeVariantOfferId(item.variantOfferId),
      variantIdentityRequired: item.variantIdentityRequired ?? Boolean(item.variantReference),
      quantity: item.quantity,
      logoFormat: item.logoFormat === "advisor_review" ? "advisor_review" : "none",
      imageUrl: publicImage(item.imageUrl),
    })),
  });
}

/** Descarta entradas inválidas y conserva una sola línea por identidad. */
export function deserializeQuoteCart(raw: string | null): QuoteSelectionItem[] {
  if (!raw || raw.length > 250_000) return [];
  try {
    const envelope = record(JSON.parse(raw));
    if (envelope?.version !== 1 || !Array.isArray(envelope.items)) return [];
    const result: QuoteSelectionItem[] = [];
    const seen = new Set<string>();
    for (const value of envelope.items.slice(0, MAX_QUOTE_LINES)) {
      const item = record(value);
      const color = record(item?.color);
      const productId = shortText(item?.productId, 36);
      const name = shortText(item?.name, 300);
      const sku = shortText(item?.sku) ?? "";
      const colorId = shortText(color?.id, 100);
      const colorName = shortText(color?.name);
      const quantity = item?.quantity;
      if (!productId || !PRODUCT_ID.test(productId) || !name || !colorId || !colorName ||
          !Number.isInteger(quantity) || typeof quantity !== "number" || quantity < 1 || quantity > 1_000_000 ||
          (item?.logoFormat !== "none" && item?.logoFormat !== "advisor_review")) continue;
      const logoFormat = item.logoFormat;
      const rule = PUBLIC_PERSONALIZATION_RULES[logoFormat];
      const reference = normalizePublicVariantReference(item.variantReference);
      const restored: QuoteSelectionItem = {
        cartId: result.length + 1,
        productId,
        name,
        sku,
        claveProducto: shortText(item.claveProducto) ?? sku,
        color: {
          id: colorId,
          name: colorName,
          claveVariante: shortText(color?.claveVariante),
          hex: "#94a3b8",
          stock: 0,
          imgAlt: name,
        },
        variantReference: reference && reference.length <= 40 ? reference : undefined,
        variantOfferId: normalizeVariantOfferId(item.variantOfferId),
        // Las selecciones antiguas sin indicador deben elegirse de nuevo.
        variantIdentityRequired: typeof item.variantIdentityRequired === "boolean"
          ? item.variantIdentityRequired : true,
        quantity,
        logoFormat,
        personalizacionSolicitadaCliente: {
          tipo: logoFormat,
          ...rule,
          requiereRevision: logoFormat === "advisor_review",
        },
        requiereRevisionTecnica: logoFormat === "advisor_review",
        imageUrl: publicImage(item.imageUrl),
        pricing: null,
        hasVirtualSample: false,
      };
      const key = quoteLineKey(restored);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(restored);
    }
    return result;
  } catch {
    return [];
  }
}

export function loadQuoteCart(): QuoteSelectionItem[] {
  try {
    return typeof window === "undefined" ? [] : deserializeQuoteCart(window.localStorage.getItem(QUOTE_CART_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveQuoteCart(items: QuoteSelectionItem[]): void {
  try {
    if (typeof window === "undefined") return;
    if (items.length === 0) window.localStorage.removeItem(QUOTE_CART_STORAGE_KEY);
    else window.localStorage.setItem(QUOTE_CART_STORAGE_KEY, serializeQuoteCart(items));
  } catch {
    // El flujo sigue disponible en memoria si el navegador bloquea el almacenamiento.
  }
}
