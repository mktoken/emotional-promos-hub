import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import {
  buildForPromotionalVariantEvidence,
  normalizeForPromotionalKeyPart,
  reconcileForPromotionalItems,
  validateForPromotionalOfferIdentity,
} from "../functions/_shared/forpromotional-reconciliation.ts";

// Synthetic records illustrating the two observed mismatches. They do not
// claim to reproduce the provider's current catalog, prices, or identifiers.
function item(sku: string, color: string, model: string, stock: number, extra = {}) {
  return {
    id_articulo: sku,
    id_artd: `${sku}-${color}`,
    modelo: model,
    color,
    talla: "",
    nombre_artd: `Producto ${color}`,
    precio: 88,
    precio_desc: 66,
    opc_promo: "N",
    opc_unico: "N",
    inventario: stock,
    ...extra,
  };
}

function offer(variant: ReturnType<typeof reconcileForPromotionalItems>["variants"][number]) {
  return {
    variant_sku: variant.variantSku,
    color_nombre: variant.item.color,
    modelo: variant.item.modelo,
    talla: normalizeForPromotionalKeyPart(variant.item.talla),
  };
}

describe("ForPromotional private variant evidence", () => {
  for (const example of [
    { sku: "AG 005", color: "CAFE", model: "DENIK", blackStock: 100, colorStock: 80 },
    { sku: "AG 008", color: "AZUL", model: "NOVARA", blackStock: 5607, colorStock: 4397 },
  ]) {
    it(`keeps the ${example.sku} color's own evidence when the base has another color`, () => {
      const black = item(example.sku, "NEGRO", example.model, example.blackStock);
      const color = item(example.sku, example.color, example.model, example.colorStock);
      const result = reconcileForPromotionalItems([black, color]);
      const blackVariant = result.variants.find((v) => v.item.color === "NEGRO")!;
      const colorVariant = result.variants.find((v) => v.item.color === example.color)!;

      assert.equal(result.uniqueVariants, 2);
      assert.notEqual(blackVariant.variantKey, colorVariant.variantKey);
      assert.deepEqual(buildForPromotionalVariantEvidence(blackVariant).raw_records, [black]);
      assert.deepEqual(buildForPromotionalVariantEvidence(colorVariant).raw_records, [color]);
      assert.equal(colorVariant.stockQty, example.colorStock);
      assert.deepEqual(validateForPromotionalOfferIdentity(colorVariant, example.sku, offer(colorVariant)), []);

      const wrongColor = { ...offer(colorVariant), color_nombre: "NEGRO" };
      assert.deepEqual(
        validateForPromotionalOfferIdentity(colorVariant, example.sku, wrongColor),
        ["color_nombre"],
      );
      assert.ok(validateForPromotionalOfferIdentity(colorVariant, example.sku, offer(blackVariant))
        .includes("variant_sku"));
    });
  }

  it("rejects a wrong base, model, size, or missing offer fields", () => {
    const variant = reconcileForPromotionalItems([item("AG 005", "CAFE", "DENIK", 80)]).variants[0];
    assert.deepEqual(
      validateForPromotionalOfferIdentity(variant, "OTHER", {
        ...offer(variant),
        modelo: "OTHER",
        talla: "XL",
      }),
      ["provider_sku", "modelo", "talla"],
    );
    const incomplete = { variant_sku: variant.variantSku };
    assert.deepEqual(
      validateForPromotionalOfferIdentity(variant, "AG 005", incomplete),
      ["color_nombre", "modelo", "talla"],
    );
  });

  it("preserves duplicate raw records and fingerprints non-price changes", () => {
    const original = item("AG 005", "CAFE", "DENIK", 80);
    const second = { ...original, categoria: "OFICINA", descripcion: "Versión A" };
    const first = reconcileForPromotionalItems([original, second]);
    const reordered = reconcileForPromotionalItems([
      Object.fromEntries(Object.entries(second).reverse()), original,
    ]);
    const changed = reconcileForPromotionalItems([original, { ...second, descripcion: "Versión B" }]);
    assert.equal(first.variants[0].apiOccurrences, 2);
    assert.deepEqual(buildForPromotionalVariantEvidence(first.variants[0]).raw_records, [original, second]);
    assert.equal(first.sourceFingerprintInput, reordered.sourceFingerprintInput);
    assert.notEqual(first.sourceFingerprintInput, changed.sourceFingerprintInput);
  });

  it("blocks contradictory cost and stock even when the variant key is the same", () => {
    const original = item("AG 005", "CAFE", "DENIK", 80);
    const result = reconcileForPromotionalItems([
      original, { ...original, precio_desc: 67, inventario: 79 },
    ]);
    assert.deepEqual(result.variants[0].conflictFields, ["unit_cost", "stock_qty"]);
    assert.equal(buildForPromotionalVariantEvidence(result.variants[0]).raw_records.length, 2);
  });

  it("rejects malformed identity fields and flags normalized key collisions", () => {
    const original = item("AG 005", "CAFE", "A B", 80);
    const result = reconcileForPromotionalItems([
      original,
      { ...original, modelo: "A_B" },
      { ...original, modelo: { invalid: true } },
      { ...original, color: "CAFE|NEGRO" },
      { ...original, id_articulo: { toString: "invalid" } },
    ]);
    assert.equal(result.invalidRecords, 3);
    assert.equal(result.uniqueVariants, 1);
    assert.ok(result.variants[0].conflictFields.includes("identity_key_collision"));
  });

  it("wires the guard before publication and writes evidence only to the private variant row", () => {
    const sync = readFileSync(new URL("../functions/sync-forpromotional-products-v2/index.ts", import.meta.url), "utf8");
    const guard = sync.indexOf("const identityMismatch = validateForPromotionalOfferIdentity(");
    const blocked = sync.indexOf('publicationState = "ambiguous"', guard);
    const publishable = sync.indexOf('publicationState = "publishable"', guard);
    assert.ok(guard >= 0 && blocked > guard && publishable > blocked);
    assert.ok(sync.slice(blocked, publishable).includes("continue;"));
    assert.ok(sync.includes("variant_evidence: buildForPromotionalVariantEvidence(variant)"));
  });
});
