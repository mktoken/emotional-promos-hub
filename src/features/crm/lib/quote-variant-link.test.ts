import { describe, expect, it } from "vitest";
import type { SafeProductMatch } from "./product-lookup";
import { mapLeadArticulosToItems } from "./formal-quote-mapping";
import { hasQuoteProductLink, initialPublicQuoteProductRef, isSameQuoteProduct, linkQuoteProduct, priceOnQuoteProductLink, readQuoteVariantIdentity, unlinkQuoteProduct } from "./quote-variant-reference";

const original = {
  producto_id: "product-a", oferta_id: "offer-a", referencia_variante: "39294",
  sku_variante: "sku-a", material: "PET", precio_referencia_cliente: 18,
  subtotal_referencia_cliente: 4500, label: "Con mi logo",
};
const match = (ref_id: string, source: SafeProductMatch["source"] = "publico"): SafeProductMatch => ({
  source, ref_id, id_interno: ref_id, sku_base: ref_id, nombre: null,
  descripcion: null, categoria: null, imagen_url: null, precio_desde_mxn: null,
  color_default: null, unidad: null, scales: [], has_scales: false,
});

describe("vínculo de producto y variante en CRM", () => {
  it("conserva la oferta exacta al volver a vincular el mismo producto público", () => {
    expect(isSameQuoteProduct(original, match("product-a"))).toBe(true);
    const linked = linkQuoteProduct(original, match("product-a"));
    expect(readQuoteVariantIdentity(linked)).toEqual({ offerId: "offer-a", reference: "39294", sku: "sku-a" });
    expect(linked).toMatchObject({ producto_id: "product-a", material: "PET", label: "Con mi logo" });
    expect(isSameQuoteProduct(linked, match("product-a"))).toBe(true);
  });

  it("elimina la oferta anterior al cambiar de producto y conserva la personalización", () => {
    const linked = linkQuoteProduct(original, match("product-b"));
    expect(linked).toMatchObject({ producto_id: "product-b", label: "Con mi logo",
      __product_ref: { source: "publico", ref_id: "product-b" } });
    expect(readQuoteVariantIdentity(linked)).toEqual({ offerId: null, reference: null, sku: null });
    expect(linked).not.toHaveProperty("material");
    expect(linked).not.toHaveProperty("precio_referencia_cliente");
    expect(linked).not.toHaveProperty("subtotal_referencia_cliente");
    expect(original.oferta_id).toBe("offer-a");
  });

  it("desvincula la identidad sin borrar la personalización del cliente", () => {
    const linked = linkQuoteProduct(original, match("product-a"));
    expect(unlinkQuoteProduct(linked)).toEqual({ label: "Con mi logo" });
  });

  it("no confunde identificadores de las fuentes pública y B2B", () => {
    const linked = linkQuoteProduct(original, match("product-a", "b2b"));
    expect(linked).not.toHaveProperty("producto_id");
    expect(linked).toMatchObject({ __product_ref: { source: "b2b", ref_id: "product-a" } });
    expect(readQuoteVariantIdentity(linked).offerId).toBeNull();
    expect(isSameQuoteProduct(linked, match("product-a", "publico"))).toBe(false);
  });

  it("limpia vínculos históricos que ya contienen identidades contradictorias", () => {
    const inconsistent = { ...original, __product_ref: { source: "publico", ref_id: "product-b" } };
    expect(isSameQuoteProduct(inconsistent, match("product-b"))).toBe(false);
    const repaired = linkQuoteProduct(inconsistent, match("product-b"));
    expect(repaired.producto_id).toBe("product-b");
    expect(readQuoteVariantIdentity(repaired).offerId).toBeNull();
  });

  it.each([undefined, null, "", "  "])(
    "conserva la oferta histórica pública sin producto_id (%s)", (producto_id) => {
      const legacy = { ...original, producto_id, __product_ref: { source: "publico", ref_id: "product-a" } };
      expect(isSameQuoteProduct(legacy, match("product-a"))).toBe(true);
      const linked = linkQuoteProduct(legacy, match("product-a"));
      expect(linked).toMatchObject({ producto_id: "product-a", oferta_id: "offer-a",
        referencia_variante: "39294", sku_variante: "sku-a", material: "PET" });
      expect(isSameQuoteProduct(legacy, match("product-a", "b2b"))).toBe(false);
    },
  );

  it("rechaza una identidad pública explícitamente contradictoria aunque coincida el vínculo", () => {
    const legacy = { ...original, producto_id: "product-b", __product_ref: { source: "publico", ref_id: "product-a" } };
    expect(isSameQuoteProduct(legacy, match("product-a"))).toBe(false);
    expect(linkQuoteProduct(legacy, match("product-a"))).not.toHaveProperty("oferta_id");
  });

  it("prioriza material de variante y usa material general cuando falta o es inválido", () => {
    const items = mapLeadArticulosToItems([
      { material_variante: " PET ", material: "Acero", cantidad: 1 },
      { material_variante: "  ", material: "Acero", cantidad: 1 },
      { material_variante: null, material: "Papel", cantidad: 1 },
      { material_variante: {}, material: null, cantidad: 1 },
    ]);
    expect(items.map((item) => (item.personalizacion as Record<string, unknown>).material))
      .toEqual(["PET", "Acero", "Papel", null]);
  });
});

describe("correcciones de identidad inicial y material", () => {
  const productId = "84b25154-2f84-42e8-8cdb-7f90c39480c5";
  const line = {
    producto_id: productId, oferta_id: "00000000-0000-0000-0000-000000039294",
    referencia_variante: "39294", sku: "T538-T521", precio_unitario_estimado: 18, cantidad: 250,
  };

  it.each(["N/A", "12345", "Por confirmar con asesor", "  ", "n/d", null, {}, 12345])(
    "usa el material general cuando la variante es inválida (%s)", (material_variante) => {
      const [item] = mapLeadArticulosToItems([{ ...line, material_variante, material: "Acero" }]);
      expect((item.personalizacion as Record<string, unknown>).material).toBe("Acero");
    },
  );

  it("conserva un material de variante válido y recupera especificaciones públicas", () => {
    const items = mapLeadArticulosToItems([
      { ...line, material_variante: " PET ", material: "Acero" },
      { ...line, material_variante: "N/A", material: "12345",
        especificaciones_publicas: { material: "Por confirmar", materiales: ["Acero", "PET"] } },
    ]);
    expect(items.map((i) => (i.personalizacion as Record<string, unknown>).material)).toEqual(["PET", "Acero, PET"]);
  });

  it("crea un vínculo inicial sin inventar escalas y permite desvincular la línea", () => {
    const [item] = mapLeadArticulosToItems([line]);
    const pz = item.personalizacion as Record<string, unknown>;
    expect(pz.__product_ref).toMatchObject({ source: "publico", ref_id: productId, scales: [], precio_desde_mxn: null });
    expect(hasQuoteProductLink(pz)).toBe(true);
    expect(isSameQuoteProduct(pz, match(productId))).toBe(true);
    expect(readQuoteVariantIdentity(pz).offerId).toBe(line.oferta_id);
    expect(hasQuoteProductLink(unlinkQuoteProduct(pz))).toBe(false);
    expect(item.precio_unitario).toBe(18);
  });

  it("permite desvincular registros históricos sin referencia de búsqueda", () => {
    expect(hasQuoteProductLink({ producto_id: productId, oferta_id: "offer" })).toBe(true);
    expect(hasQuoteProductLink({ oferta_id: "offer" })).toBe(true);
    expect(initialPublicQuoteProductRef({ producto_id: "legacy" })).toBeNull();
    expect(hasQuoteProductLink({ label: "Con mi logo" })).toBe(false);
  });

  it("no sustituye el precio de la variante al revincular el mismo producto", () => {
    expect(priceOnQuoteProductLink(true, 25)).toBeUndefined();
    expect(priceOnQuoteProductLink(true, null)).toBeUndefined();
    expect(priceOnQuoteProductLink(false, 25.127)).toBe(25.13);
    expect(priceOnQuoteProductLink(false, null)).toBe(0);
    expect(priceOnQuoteProductLink(false, Infinity)).toBe(0);
  });
});
