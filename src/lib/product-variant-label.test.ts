import { describe, expect, it } from "vitest";
import { normalizeProductCommercialName, normalizeProductVariantLabel, normalizePublicColorLabel, normalizePublicVariantReference, resolveProductVariantLabel, resolveProjectedCommercialName } from "./product-variant-label";

describe("normalizeProductVariantLabel", () => {
  it("preserves readable string variant labels", () => {
    expect(normalizeProductVariantLabel(" AZUL ")).toBe("AZUL");
    expect(normalizeProductVariantLabel("TRANSPARENTE")).toBe("TRANSPARENTE");
  });

  it("reads the textual value from object-shaped color payloads", () => {
    expect(normalizeProductVariantLabel({ color_nombre: { nombre: "Azul" } })).toBe("Azul");
    expect(normalizeProductVariantLabel({ label: "Negro" })).toBe("Negro");
    expect(normalizeProductVariantLabel({ value: { name: "Rojo" } })).toBe("Rojo");
  });

  it("does not coerce unknown objects into [object Object]", () => {
    expect(normalizeProductVariantLabel({ id: "blue-01" })).toBeNull();
    expect(normalizeProductVariantLabel({})).toBeNull();
    expect(normalizeProductVariantLabel(null)).toBeNull();
  });

  it("keeps the known FRESCA color labels intact", () => {
    const frescaColors = ["AZUL", "VERDE", "ROJO", "NEGRO", "TRANSPARENTE", "NARANJA"];
    expect(frescaColors.map((color) => normalizeProductVariantLabel(color))).toEqual(frescaColors);
  });

  it("removes technical color prefixes while preserving the commercial value", () => {
    expect(normalizeProductVariantLabel("COLOR: MOR / COLOR NAME: Morado / MATERIAL: Plástico")).toBe("Morado");
    expect(normalizeProductVariantLabel("COLOR: AZUL")).toBe("AZUL");
  });

  it("does not turn unresolved technical values into a color label", () => {
    expect(normalizeProductVariantLabel("OTHER: UNRESOLVED")).toBeNull();
    expect(normalizeProductVariantLabel("G4 provider model kbi")).toBeNull();
    expect(normalizeProductVariantLabel(null) ?? "Color por confirmar").toBe("Color por confirmar");
  });

  it("keeps commercial model names and rejects technical provider names", () => {
    expect(
      ["Jello Colors Bio", "Koi Bio Translúcida", "MANGA", "FRESCA"].map(normalizeProductCommercialName),
    ).toEqual(["Jello Colors Bio", "Koi Bio Translúcida", "MANGA", "FRESCA"]);
    expect(normalizeProductCommercialName("G4 provider model kbi")).toBeNull();
  });
});

describe("projected commercial names", () => {
  it("uses the exact public product name when the model label is technical", () => {
    expect(resolveProjectedCommercialName("G4 provider model lib-ski", {
      nombre: "Libreta Skin", modelo_comercial: "lib-ski-vec",
    }, ["lib-ski-vec"])).toBe("Libreta Skin");
  });

  it("preserves a valid model name and never invents a name from an identifier", () => {
    expect(resolveProjectedCommercialName("MANGA", { nombre: "Manga roja" })).toBe("MANGA");
    expect(resolveProjectedCommercialName("G4 provider model x", {
      nombre: "Producto", modelo_comercial: "SKU-1",
    }, ["SKU-1"])).toBeNull();
  });
});

describe("public variant label resolution", () => {
  it("uses the named color when the existing label is blank or a provider code", () => {
    const context = { color_code: "39050", color_nombre: "Verde manzana", variant_value: "39050" };
    expect(resolveProductVariantLabel("", context)).toBe("Verde manzana");
    expect(resolveProductVariantLabel("39050", context)).toBe("Verde manzana");
    expect(resolveProductVariantLabel("Color por confirmar", context)).toBe("Verde manzana");
  });

  it("keeps an existing named label and leaves a code-only color unknown", () => {
    const context = { color_code: "39050", color_nombre: null, variant_value: "39050" };
    expect(resolveProductVariantLabel("Verde", context)).toBe("Verde");
    expect(resolveProductVariantLabel(null, context)).toBeNull();
    expect(resolveProductVariantLabel(null, { ...context, variant_value: "Talla M" })).toBe("Talla M");
  });
});

describe("public color labels", () => {
  it("rejects numeric identifiers without needing color_code", () => {
    for (const value of ["39050", 39050, " COLOR: 39050 ", { nombre: "39050" }, " 39050 "]) {
      expect(normalizePublicColorLabel(value)).toBeNull();
    }
    expect(normalizePublicColorLabel("Azul translúcido")).toBe("Azul translúcido");
    expect(normalizePublicColorLabel("COLOR: AZUL")).toBe("AZUL");
    expect(normalizePublicColorLabel("Color por confirmar")).toBeNull();
  });

  it("prefers a named color and leaves code-only or missing values unknown", () => {
    expect(resolveProductVariantLabel("39050", {
      color_nombre: "Verde manzana", variant_value: "39050",
    })).toBe("Verde manzana");
    expect(resolveProductVariantLabel(null, {
      color_code: null, color_nombre: null, variant_value: "39050",
    })).toBeNull();
    expect(resolveProductVariantLabel("ABC", {
      color_code: "ABC", color_nombre: null, variant_value: "ABC",
    })).toBeNull();
    expect(resolveProductVariantLabel("Verde", {
      color_code: "39050", color_nombre: "Azul", variant_value: "39050",
    })).toBe("Verde");
  });
});

describe("public variant references", () => {
  it("keeps numeric identifiers distinct from color labels", () => {
    expect(["39294", "39057", 39312, "39050", "39053", "39052"].map(normalizePublicVariantReference)).toEqual([
      "39294", "39057", "39312", "39050", "39053", "39052",
    ]);
    expect(normalizePublicVariantReference("Verde manzana")).toBeNull();
    expect(normalizePublicVariantReference("39-050")).toBeNull();
  });
});
