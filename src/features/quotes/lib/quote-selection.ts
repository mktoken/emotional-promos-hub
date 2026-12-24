import type { QuoteItem } from "@/data/mockData";
import type { PublicPriceQuote } from "@/features/catalog/lib/public-product-price";
import { normalizeVariantOfferId } from "./variant-identity";
import type { QuoteRequestItem } from "@/features/quotes/lib/public-quote-request";

/**
 * Selección temporal de productos para la solicitud de cotización.
 * Los datos visuales (nombre, imagen, clave, último precio consultado) no son
 * autoridad y nunca se envían al backend como precio.
 */
export type QuoteSelectionItem = Omit<QuoteItem, "estimatedUnit" | "estimatedTotal"> & {
  /** Último resultado autoritativo conocido. Solo estimación visual. */
  pricing?: PublicPriceQuote | null;
  /** Referencia pública de la variante cuando el producto comparte SKU. */
  variantReference?: string;
  /** Oferta exacta verificada por el servidor al enviar. */
  variantOfferId?: string;
  variantIdentityRequired?: boolean;
};

export type NewQuoteSelectionItem = Omit<QuoteSelectionItem, "cartId">;

export const PUBLIC_PERSONALIZATION_RULES = {
  none: {
    label: "Sin personalización",
    status: "allowed",
    message: "Cotizaremos el producto sin impresión ni grabado.",
  },
  advisor_review: {
    label: "Con mi logo",
    status: "manual_review",
    message: "El asesor confirmará la técnica, viabilidad y costo según el producto y tu logo.",
  },
} as const;

/** Identidad estable de una línea. El precio y la cantidad no forman parte de ella. */
export function quoteLineKey(item: NewQuoteSelectionItem | QuoteSelectionItem): string {
  const offerId = normalizeVariantOfferId(item.variantOfferId);
  const variant = offerId ? ["offer", offerId] : item.variantReference
    ? ["reference", item.variantReference]
    : item.color?.name && item.color.name !== "Color por confirmar"
      ? ["color", item.color.claveVariante || "", item.color.name]
      : ["unresolved", item.color?.claveVariante || "", item.color?.id || ""];
  return JSON.stringify([
    item.productId,
    offerId ? "" : item.claveProducto || item.sku || "",
    variant,
    item.logoFormat || "",
    item.personalizacionSugeridaEconomica?.incluida ? item.personalizacionSugeridaEconomica.tipo : "",
  ]);
}

export function addQuoteSelection(
  previous: QuoteSelectionItem[],
  incoming: QuoteSelectionItem,
): QuoteSelectionItem[] {
  const key = quoteLineKey(incoming);
  const index = previous.findIndex((item) => quoteLineKey(item) === key);
  if (index < 0) return [...previous, incoming];
  return previous.map((item, position) => position === index
    ? { ...item, ...incoming, cartId: item.cartId, quantity: Math.min(item.quantity + incoming.quantity, 1_000_000), pricing: null }
    : item);
}

export function isQuoteSelectionIdentifiable(item: QuoteSelectionItem): boolean {
  return (item.variantIdentityRequired === false || (!item.variantIdentityRequired && !item.variantReference)) ||
    Boolean(normalizeVariantOfferId(item.variantOfferId));
}

function normalizeColor(item: QuoteSelectionItem): string | undefined {
  const name = item.color?.name?.trim();
  return name && name.length > 0 ? name : undefined;
}

function normalizeObservation(value: string | undefined): string | undefined {
  const observation = value?.trim().slice(0, 500);
  return observation || undefined;
}

/** Whitelist estricta: solo los campos que el RPC admite. */
export function buildQuoteRequestItems(
  items: QuoteSelectionItem[],
  observationsByCartId?: Record<number, string>,
): QuoteRequestItem[] {
  return items.map((item) => {
    const requestItem: QuoteRequestItem = {
      product_id: item.productId,
      quantity: Math.trunc(item.quantity),
    };

    const offerId = normalizeVariantOfferId(item.variantOfferId);
    if (offerId) requestItem.variant_offer_id = offerId;

    const observation = normalizeObservation(observationsByCartId?.[item.cartId]);
    if (observation) requestItem.observation = observation;

    const color = normalizeColor(item);
    if (color) requestItem.color = color;

    const requested = item.personalizacionSolicitadaCliente;
    if (requested || item.logoFormat) {
      const personalization: QuoteRequestItem["personalization"] = {};
      const type = requested?.tipo ?? item.logoFormat;
      if (type) personalization.type = type;
      if (requested?.label) personalization.label = requested.label;
      if (requested?.message) personalization.message = requested.message;
      if (typeof item.requiereRevisionTecnica === "boolean") {
        personalization.requires_review = item.requiereRevisionTecnica;
      }
      if (Object.keys(personalization).length > 0) requestItem.personalization = personalization;
    }

    return requestItem;
  });
}
