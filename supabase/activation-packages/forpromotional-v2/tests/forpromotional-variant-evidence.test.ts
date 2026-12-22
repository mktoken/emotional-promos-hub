import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import {
  buildForPromotionalVariantEvidence,
  fingerprintForPromotionalReconciliation,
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

  it("preserves duplicate raw records and fingerprints non-price changes", async () => {
    const original = item("AG 005", "CAFE", "DENIK", 80);
    const second = { ...original, categoria: "OFICINA", descripcion: "Versión A" };
    const first = reconcileForPromotionalItems([original, second]);
    const reordered = reconcileForPromotionalItems([
      Object.fromEntries(Object.entries(second).reverse()), original,
    ]);
    const changed = reconcileForPromotionalItems([original, { ...second, descripcion: "Versión B" }]);
    assert.equal(first.variants[0].apiOccurrences, 2);
    assert.deepEqual(buildForPromotionalVariantEvidence(first.variants[0]).raw_records, [original, second]);
    const fingerprint = await fingerprintForPromotionalReconciliation(first);
    assert.equal(fingerprint, await fingerprintForPromotionalReconciliation(reordered));
    assert.notEqual(fingerprint, await fingerprintForPromotionalReconciliation(changed));
  });

  it("keeps raw records out of the serialized summary", () => {
    const description = "X".repeat(8192);
    const result = reconcileForPromotionalItems([
      item("AG 005", "CAFE", "DENIK", 80, { descripcion: description }),
    ]);
    assert.ok(!result.sourceFingerprintInput.includes(description));
    assert.ok(result.sourceFingerprintInput.length < 4096);
    assert.equal(buildForPromotionalVariantEvidence(result.variants[0]).raw_records[0].descripcion, description);
  });

  it("fingerprints nested records across batch boundaries and preserves multiplicity", async () => {
    const original = item("AG 008", "AZUL", "NOVARA", 4397);
    const records = Array.from({ length: 65 }, (_, index) => ({
      ...original, detalle: { indice: index, medidas: [10, 20] },
    }));
    const reordered = [...records].reverse().map((record) => ({
      ...record, detalle: { medidas: record.detalle.medidas, indice: record.detalle.indice },
    }));
    const changed = structuredClone(records);
    changed[64].detalle.medidas[1] = 21;
    const fingerprint = await fingerprintForPromotionalReconciliation(reconcileForPromotionalItems(records));
    assert.equal(fingerprint, await fingerprintForPromotionalReconciliation(reconcileForPromotionalItems(reordered)));
    assert.notEqual(fingerprint, await fingerprintForPromotionalReconciliation(reconcileForPromotionalItems(changed)));
    assert.notEqual(fingerprint, await fingerprintForPromotionalReconciliation(reconcileForPromotionalItems(records.slice(1))));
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
