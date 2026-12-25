import { describe, expect, it } from "vitest";
import { normalizeVariantOfferId, resolveSingleVariantOfferId } from "./variant-identity";
import { addQuoteSelection, buildQuoteRequestItems, isQuoteSelectionIdentifiable, type QuoteSelectionItem } from "./quote-selection";
import { deserializeQuoteCart, serializeQuoteCart } from "./quote-cart-storage";

const first = "00000000-0000-0000-0000-000000039294";
const second = "00000000-0000-0000-0000-000000039057";
const line: QuoteSelectionItem = {
  cartId: 1, productId: "84b25154-2f84-42e8-8cdb-7f90c39480c5",
  name: "Botella Hawaii-Maui", sku: "T538-T521", claveProducto: "T538-T521",
  color: { id: "c0", name: "Color por confirmar", hex: "#999999", stock: 14, imgAlt: "Botella" },
  variantReference: "39294", variantOfferId: first, variantIdentityRequired: true,
  quantity: 250, logoFormat: "none", hasVirtualSample: false,
};

describe("identidad exacta de la variante", () => {
  it("resuelve únicamente ofertas inequívocas y no confunde el SKU del producto con el de variante", () => {
    expect(resolveSingleVariantOfferId([{ oferta_id: second }])).toBe(second);
    expect(resolveSingleVariantOfferId([{ oferta_id: first }, { oferta_id: second }])).toBeUndefined();
    expect(resolveSingleVariantOfferId([{ oferta_id: first }, { oferta_id: first }])).toBe(first);
    expect(resolveSingleVariantOfferId([{ oferta_id: "39294" }])).toBeUndefined();
    expect(resolveSingleVariantOfferId([])).toBeUndefined();
    expect(normalizeVariantOfferId("39057")).toBeUndefined();
  });

  it("conserva dos ofertas del mismo producto y sus cantidades hasta el RPC, sin enviar precios", () => {
    const other = { ...line, cartId: 2, variantReference: "39057", variantOfferId: second, quantity: 100 };
    const merged = addQuoteSelection([line], other);
    expect(merged).toHaveLength(2);
    const restored = deserializeQuoteCart(serializeQuoteCart(merged));
    expect(restored.map((item) => item.variantOfferId)).toEqual([first, second]);
    expect(buildQuoteRequestItems(restored)).toEqual([
      { product_id: line.productId, quantity: 250, color: "Color por confirmar", variant_offer_id: first,
        personalization: { type: "none", label: "Sin personalización", message: "Cotizaremos el producto sin impresión ni grabado.", requires_review: false } },
      { product_id: line.productId, quantity: 100, color: "Color por confirmar", variant_offer_id: second,
        personalization: { type: "none", label: "Sin personalización", message: "Cotizaremos el producto sin impresión ni grabado.", requires_review: false } },
    ]);
    expect(addQuoteSelection(restored, { ...line, sku: "otro SKU visual", quantity: 50 })).toHaveLength(2);
  });

  it("bloquea selecciones antiguas sin identidad verificable", () => {
    const raw = JSON.parse(serializeQuoteCart([line]));
    delete raw.items[0].variantOfferId;
    delete raw.items[0].variantIdentityRequired;
    expect(isQuoteSelectionIdentifiable(deserializeQuoteCart(JSON.stringify(raw))[0])).toBe(false);
    expect(isQuoteSelectionIdentifiable({ ...line, variantOfferId: undefined })).toBe(false);
    expect(isQuoteSelectionIdentifiable({ ...line, variantOfferId: undefined, variantIdentityRequired: false })).toBe(true);
  });
});
