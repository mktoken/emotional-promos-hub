import { describe, expect, it } from "vitest";
import { addQuoteSelection, quoteLineKey, type QuoteSelectionItem } from "./quote-selection";
import { deserializeQuoteCart, serializeQuoteCart } from "./quote-cart-storage";

const line: QuoteSelectionItem = {
  cartId: 10,
  productId: "84b25154-2f84-42e8-8cdb-7f90c39480c5",
  name: 'BOTELLA "HAWAII - MAUI"',
  sku: "T538-T521",
  claveProducto: "T538-T521",
  color: { id: "c1", name: "Color por confirmar", hex: "#94a3b8", stock: 749, imgAlt: "Botella" },
  variantReference: "39050",
  variantOfferId: "00000000-0000-0000-0000-000000039050",
  variantIdentityRequired: true,
  quantity: 250,
  logoFormat: "none",
  hasVirtualSample: false,
  imageUrl: "https://example.com/bottle.jpg",
  pricing: {
    status: "priced", currency: "MXN", unitPriceBeforeTaxMxn: 20.4,
    minimumQuantity: 66, pricingGenerationId: "old", requestedQuantity: 250, isValidQuantity: true,
  },
};

describe("persistencia de la solicitud pública", () => {
  it("restaura producto, referencia, cantidad y personalización sin precio ni datos del formulario", () => {
    const input = { ...line, contact: { email: "private@example.com" }, observation: "dato privado" };
    const raw = serializeQuoteCart([input]);
    expect(raw).not.toMatch(/private@example|dato privado|20\.4|pricing|stock|contact|observation/);
    const [restored] = deserializeQuoteCart(raw);
    expect(restored).toMatchObject({
      productId: line.productId, sku: line.sku, variantReference: "39050",
      quantity: 250, color: { id: "c1", name: "Color por confirmar" }, logoFormat: "none", pricing: null,
      imageUrl: line.imageUrl,
    });
    expect(quoteLineKey(restored)).toBe(quoteLineKey(line));
  });

  it("separa variantes y suma una sola línea al agregar de nuevo la misma", () => {
    const other = { ...line, cartId: 11, variantReference: "39294", variantOfferId: "00000000-0000-0000-0000-000000039294", quantity: 100 };
    const restored = deserializeQuoteCart(serializeQuoteCart([line, other]));
    expect(restored).toHaveLength(2);
    const merged = addQuoteSelection(restored, { ...line, cartId: 12, quantity: 50 });
    expect(merged).toHaveLength(2);
    expect(merged.map((item) => [item.variantReference, item.quantity])).toEqual([
      ["39050", 300], ["39294", 100],
    ]);
    expect(merged[0].pricing).toBeNull();
  });

  it("distingue colores conocidos aunque compartan el SKU del producto", () => {
    const red = { ...line, variantReference: undefined, variantOfferId: undefined, variantIdentityRequired: false, color: { ...line.color, id: "c0", name: "Rojo" } };
    const blue = { ...red, cartId: 11, color: { ...red.color, id: "c1", name: "Azul" } };
    expect(addQuoteSelection([red], blue)).toHaveLength(2);
  });

  it("ignora datos inválidos, duplicados y URLs con parámetros", () => {
    expect(deserializeQuoteCart("{")).toEqual([]);
    expect(deserializeQuoteCart(JSON.stringify({ version: 2, items: [line] }))).toEqual([]);
    const raw = JSON.parse(serializeQuoteCart([line, line, { ...line, quantity: -1 }]));
    raw.items[0].imageUrl = "https://example.com/image?token=secret";
    const restored = deserializeQuoteCart(JSON.stringify(raw));
    expect(restored).toHaveLength(1);
    expect(restored[0].imageUrl).toBeUndefined();
  });

  it("reconstruye la opción de logo desde el catálogo de opciones públicas", () => {
    const [restored] = deserializeQuoteCart(serializeQuoteCart([{ ...line, logoFormat: "advisor_review" }]));
    expect(restored.personalizacionSolicitadaCliente).toMatchObject({
      tipo: "advisor_review", label: "Con mi logo", requiereRevision: true,
    });
  });
});
