import { describe, expect, it } from "vitest";

import {
  hasModelResults,
  hasOnlyModelResults,
  isCatalogModelProjectionPayload,
  modelProjectionToCatalogCard,
  projectionToCatalogCard,
  projectionImageUrls,
  projectionImageUrlsByRole,
  approvedProjectionImageUrls,
  authorizedG4VariantImageUrls,
  resolveCatalogCardPublicNames,
  findProjectedVariantIndex,
} from "@/lib/catalog-model-projection";

describe("model-level catalog projection adapter", () => {
  it("accepts only explicit model results and preserves the variant count", () => {
    const row = {
      result_grain: "MODEL_RESULT",
      result_id: "model-id",
      model_key: "G4_EBC_TRN",
      canonical_model_name: "Modelo EBC",
      default_producto_b2b_id: "product-id",
      selected_variant_sku: "EBC-TRN-A",
      eligible_variant_count: 11,
      variants: [{
        producto_b2b_id: "product-id", sku: "EBC-TRN-A", public_eligible: true,
        card_price: { status: "priced", amount_mxn: 18.5, currency: "MXN" }, minimum_quantity: 100,
      }],
      representative_image: { url: "https://example.test/model.webp" },
      card_price: { status: "priced", amount_mxn: 18.5, currency: "MXN" },
      card_moq: 100,
      category: { slug: "escritura", name: "Escritura" },
      relevance: 120,
      total_count: 104,
    };

    expect(hasOnlyModelResults([row])).toBe(true);
    expect(hasModelResults([row])).toBe(true);
    expect(modelProjectionToCatalogCard(row)).toMatchObject({
      id: "product-id",
      model_key: "G4_EBC_TRN",
      selected_variant_sku: "EBC-TRN-A",
      eligible_variant_count: 11,
      precio_desde_mxn: 18.5,
      categoria_slug: "escritura",
    });
  });

  it("uses the matched variant's image, price and minimum for an exact SKU search", () => {
    const card = modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT",
      model_key: "manga",
      default_producto_b2b_id: "blue",
      selected_variant_sku: "manga-rojo",
      search_match: { kind: "variant_sku" },
      representative_image: { role: "VARIANT_MASTER", status: "PUBLIC_READY", url: "https://example.test/blue.webp" },
      card_price: { status: "priced", amount_mxn: 10, currency: "MXN" },
      card_moq: 50,
      variants: [
        { producto_b2b_id: "blue", sku: "manga-azu", public_eligible: true },
        {
          producto_b2b_id: "red", sku: "manga-rojo", public_eligible: true,
          image: { role: "VARIANT_MASTER", status: "PUBLIC_READY", url: "https://example.test/red.webp" },
          card_price: { status: "priced", amount_mxn: 15, currency: "MXN" }, minimum_quantity: 100,
        },
      ],
    });
    expect(card).toMatchObject({
      id: "red", selected_variant_sku: "manga-rojo", is_exact_variant_match: true,
      imagenes: ["https://example.test/red.webp"], precio_desde_mxn: 15, minimum_quantity: 100,
    });
  });

  it("never substitutes a sibling's price or image for an unpriced matched variant", () => {
    const card = modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT", model_key: "manga", default_producto_b2b_id: "blue",
      selected_variant_sku: "manga-rojo", search_match: { kind: "provider_sku" },
      representative_image: { role: "VARIANT_MASTER", status: "PUBLIC_READY", url: "https://example.test/blue.webp" },
      card_price: { status: "priced", amount_mxn: 10, currency: "MXN" },
      variants: [{ producto_b2b_id: "red", sku: "manga-rojo", public_eligible: true,
        image: { role: "VARIANT_MASTER", status: "NOT_READY", url: null },
        card_price: { status: "unavailable", amount_mxn: null, currency: "MXN" } }],
    });
    expect(card).toMatchObject({ id: "red", imagenes: [], public_price_status: "unavailable" });
    expect(card?.precio_desde_mxn).toBeNull();
  });

  it("rejects the current variant fallback as a model result", () => {
    const row = {
      result_grain: "VARIANT_RESULT",
      result_id: "product-id",
      default_producto_b2b_id: "product-id",
      selected_variant_sku: "SKU-1",
      canonical_model_name: "Producto legacy",
      representative_image: { value: ["https://example.test/a.webp"] },
      card_price: { status: "request_quote", amount_mxn: null, currency: "MXN" },
      category: null,
      card_moq: null,
    };
    expect(hasOnlyModelResults([row])).toBe(false);
    expect(hasModelResults([row])).toBe(false);
    expect(projectionToCatalogCard(row)).toMatchObject({ id: "product-id", model_key: null });
  });

  it("keeps a valid V2 page made only of standalone variants authoritative", () => {
    const rows = Array.from({ length: 24 }, (_, index) => ({
      result_grain: "VARIANT_RESULT",
      result_id: `product-${index}`,
      default_producto_b2b_id: `product-${index}`,
      selected_variant_sku: `SKU-${index}`,
      canonical_model_name: "Standalone product",
      representative_image: { value: [`https://example.test/${index}.webp`] },
      card_price: { status: "request_quote", amount_mxn: null, currency: "MXN" },
      category: null,
      card_moq: null,
      total_count: 1340,
    }));

    expect(isCatalogModelProjectionPayload(rows)).toBe(true);
    expect(rows.map(projectionToCatalogCard)).toHaveLength(24);
    expect(projectionToCatalogCard(rows[0])?.total_count).toBe(1340);
  });

  it("rejects a malformed projection payload so the caller can use the safe fallback", () => {
    expect(isCatalogModelProjectionPayload([{ result_grain: "UNKNOWN_RESULT" }])).toBe(false);
    expect(isCatalogModelProjectionPayload(null)).toBe(false);
  });

  it("normalizes representative and variant image shapes without inventing URLs", () => {
    expect(projectionImageUrls({ url: "https://example.test/a.webp" })).toEqual([
      "https://example.test/a.webp",
    ]);
    expect(projectionImageUrls({ url: null })).toEqual([]);
    expect(projectionImageUrls({ value: ["https://example.test/value.webp"] })).toEqual([
      "https://example.test/value.webp",
    ]);
  });

  it("extracts only explicitly model-scoped representative assets", () => {
    expect(
      projectionImageUrlsByRole(
        {
          ordered_sources: [
            { url: "https://example.test/variant.webp", role: "VARIANT_MASTER" },
            { url: "https://example.test/model.webp", role: "MODEL_MASTER" },
            { value: ["https://example.test/public.webp"], role: "PUBLIC_RUNTIME_ALTERNATIVE" },
          ],
        },
        ["MODEL_MASTER"],
      ),
    ).toEqual(["https://example.test/model.webp"]);
  });
  it("excludes unverified runtime images from grouped models", () => {
    const image = {
      role: "VARIANT_MASTER",
      status: "PUBLIC_READY",
      url: "https://example.test/approved.webp",
      ordered_sources: [
        { role: "VARIANT_MASTER", status: "PUBLIC_READY", url: "https://example.test/approved.webp" },
        { role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "UNVERIFIED", url: "https://example.test/unverified.webp" },
        "https://example.test/unscoped.webp",
      ],
    };
    expect(approvedProjectionImageUrls(image)).toEqual(["https://example.test/approved.webp"]);
    expect(modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT",
      model_key: "model",
      result_id: "id",
      representative_image: image,
    })?.imagenes).toEqual(["https://example.test/approved.webp"]);
  });

  it("requires both an approved status and a scoped role for model images", () => {
    expect(approvedProjectionImageUrls([
      { role: "MODEL_MASTER", status: "NOT_READY", url: "https://example.test/not-ready.webp" },
      { role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "PUBLIC_READY", url: "https://example.test/runtime.webp" },
      { role: "MASTER", status: "PUBLIC_READY", url: "https://example.test/master.webp" },
    ], ["MODEL_MASTER", "MASTER"])).toEqual(["https://example.test/master.webp"]);
  });

  it("uses the authorized G4 photo for the selected variant", () => {
    const photo = { role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "UNVERIFIED",
      url: "https://g4mexico.com.mx/imagenesg4/principal/lib-ski-vec_zoom.jpg" };
    const card = modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT", model_key: "G4_PROVIDER_LIB_SKI",
      default_producto_b2b_id: "green", selected_variant_sku: "lib-ski-vec",
      variants: [
        { producto_b2b_id: "white", sku: "lib-ski-bla", image: {
          role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "UNVERIFIED",
          url: "https://g4mexico.com.mx/imagenesg4/principal/lib-ski-bla_zoom.jpg",
        } },
        { producto_b2b_id: "green", sku: "lib-ski-vec", image: photo,
          card_price: { status: "priced", amount_mxn: 61.19 }, minimum_quantity: 17 },
      ],
    });
    expect(card).toMatchObject({ id: "green", imagenes: [photo.url],
      precio_desde_mxn: 61.19, minimum_quantity: 17 });
  });

  it("limits the new fallback to HTTPS photos on the official G4 host", () => {
    const source = (url: string) => ({ role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "UNVERIFIED", url });
    expect(authorizedG4VariantImageUrls([
      source("https://www.g4mexico.com.mx/photo.jpg"),
      source("https://g4mexico.com.mx.evil.test/photo.jpg"),
      source("https://g4mexico.com.mx@evil.test/photo.jpg"),
      source("http://g4mexico.com.mx/photo.jpg"),
      source("https://other.test/photo.jpg"),
      { role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "NOT_READY", url: "https://g4mexico.com.mx/no.jpg" },
    ])).toEqual(["https://www.g4mexico.com.mx/photo.jpg"]);
  });

  it("does not borrow a sibling's authorized G4 photo", () => {
    const card = modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT", model_key: "model", default_producto_b2b_id: "green",
      selected_variant_sku: "green", variants: [
        { producto_b2b_id: "green", sku: "green", image: { role: "VARIANT_MASTER", status: "NOT_READY" } },
        { producto_b2b_id: "white", sku: "white", image: {
          role: "PUBLIC_RUNTIME_ALTERNATIVE", status: "UNVERIFIED", url: "https://g4mexico.com.mx/white.jpg",
        } },
      ],
    });
    expect(card?.imagenes).toEqual([]);
  });

  it("resolves technical names from the same public product only", () => {
    const card = modelProjectionToCatalogCard({
      result_grain: "MODEL_RESULT", model_key: "G4_PROVIDER_LIB_SKI",
      canonical_model_name: "G4 provider model lib-ski", default_producto_b2b_id: "green",
      selected_variant_sku: "lib-ski-vec",
    })!;
    expect(resolveCatalogCardPublicNames([card], [
      { id: "white", datos_generales: { nombre: "Otro producto" } },
      { id: "green", datos_generales: { nombre: "Libreta Skin" } },
    ])[0].nombre).toBe("Libreta Skin");
    expect(resolveCatalogCardPublicNames([card], [
      { id: "white", datos_generales: { nombre: "Otro producto" } },
    ])[0]).toEqual(card);
  });

  it("preserves the standalone product runtime fallback", () => {
    const image = { value: ["https://example.test/standalone.webp"], role: "PUBLIC_RUNTIME", status: "PUBLIC_READY" };
    expect(projectionToCatalogCard({ result_grain: "VARIANT_RESULT", result_id: "id", representative_image: image })?.imagenes).toEqual(image);
  });

});

describe("exact projected variant selection", () => {
  const variants = [
    { producto_b2b_id: "blue", sku_variante: "SKU-BLUE" },
    { producto_b2b_id: "green", sku_variante: "SKU-GREEN" },
  ];

  it("selects the requested SKU or the projection's default, regardless of array order", () => {
    expect(findProjectedVariantIndex(variants, " sku-green ", "SKU-BLUE", "green")).toBe(1);
    expect(findProjectedVariantIndex(variants, null, "SKU-GREEN", "green")).toBe(1);
  });

  it("does not substitute another SKU when the requested variant is unavailable", () => {
    expect(findProjectedVariantIndex(variants, "SKU-REMOVED", "SKU-BLUE", "blue")).toBe(-1);
  });

  it("uses the projected product ID to resolve duplicate SKU matches", () => {
    expect(findProjectedVariantIndex([
      { producto_b2b_id: "a", sku_variante: "same" },
      { producto_b2b_id: "b", sku_variante: "same" },
    ], "same", "same", "b")).toBe(1);
    expect(findProjectedVariantIndex([], null, null, null)).toBe(-1);
  });
});
