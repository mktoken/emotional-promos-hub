import { describe, expect, it } from "vitest";
import { normalizePublicProductDescription, publicProductMaterial, publicProductSpecifications } from "./public-product-specifications";
import { cdoColorName } from "../../supabase/functions/_shared/cdo-color-name";

describe("catalog product specifications", () => {
  it("shows only curated fields and never invents units", () => {
    expect(publicProductSpecifications({ especificaciones_publicas: {
      capacidad: "450 ml", medidas: "19.5x7.9x7.9 cm", costo: 123,
    } })).toEqual([{ label: "Capacidad", value: "450 ml" }, { label: "Medidas", value: "19.5x7.9x7.9 cm" }]);
    expect(publicProductSpecifications({ especificaciones_publicas: { capacidad: 450 } })).toEqual([]);
  });
  it("extracts CDO color names without stringifying objects", () => {
    expect(cdoColorName({ name: " Azul " })).toBe("Azul");
    expect(cdoColorName({ nombre: "Rojo" })).toBe("Rojo");
    expect(cdoColorName({ id: 42 }, "Negro")).toBe("Negro");
    expect(cdoColorName({ id: 42 })).toBeNull();
    expect(cdoColorName("[object Object]")).toBeNull();
  });
});

describe("explicit specifications in the public description", () => {
  it("uses labeled capacity and dimensions with units", () => {
    expect(publicProductSpecifications({
      descripcion: "Capacidad: 450 ml. Medidas del producto: 6.9 x 22.5 cm.",
    })).toEqual([{ label: "Capacidad", value: "450 ml" }, { label: "Medidas", value: "6.9 x 22.5 cm" }]);
  });
  it("keeps curated values before description values", () => {
    expect(publicProductSpecifications({
      especificaciones_publicas: { capacidad: "500 ml" },
      descripcion: "Capacidad: 450 ml.",
    })).toEqual([{ label: "Capacidad", value: "500 ml" }]);
  });
  it("does not infer units, packaging values, or zero dimensions", () => {
    expect(publicProductSpecifications({ descripcion: "Capacidad: 450. Medidas: 6 x 0 cm." })).toEqual([]);
    expect(publicProductSpecifications({ descripcion: "Caja: 12 piezas.\nCapacidad: 18 litros." })).toEqual([]);
    expect(publicProductSpecifications({ descripcion: "Capacidad de impresión: 10 ml." })).toEqual([]);
  });
  it("does not mistake a distant packaging label for product capacity", () => {
    const descripcion = "Caja máster: " + "contiene 24 unidades ".repeat(12) + "\nCapacidad: 24 litros.";
    expect(publicProductSpecifications({ descripcion })).toEqual([]);
    expect(publicProductSpecifications({
      descripcion: "Caja: 24 piezas. Capacidad del producto: 450 ml.",
    })).toEqual([{ label: "Capacidad", value: "450 ml" }]);
  });
  it("leaves conflicting values for review", () => {
    expect(publicProductSpecifications({ descripcion: "Capacidad: 450 ml. Capacidad: 500 ml." })).toEqual([]);
  });
  it("supports liters and decimal commas", () => {
    expect(publicProductSpecifications({ descripcion: "Capacidad: 18 litros; Dimensiones: 43,5 x 30 cm." }))
      .toEqual([{ label: "Capacidad", value: "18 litros" }, { label: "Medidas", value: "43,5 x 30 cm" }]);
  });
});

describe("supplier description formats", () => {
  it("reads diameter and labels without a space after punctuation", () => {
    expect(publicProductSpecifications({
      descripcion: "Botella con anillo de silicona de diferentes colores.Medidas: Ø 7 x 24,5 cm. Capacidad: 750 ml.",
    })).toEqual([
      { label: "Capacidad", value: "750 ml" },
      { label: "Medidas", value: "Ø 7 x 24,5 cm" },
    ]);
  });

  it("keeps both dimensions with and without the lid", () => {
    expect(publicProductSpecifications({
      descripcion: "Botella de plástico. Medidas:&nbsp;Ø 6,5 x 21,5 cm. (sin tapa) y&nbsp; Ø 6,5 x 25 cm. (con tapa) Capacidad: 600 ml.",
    })).toEqual([
      { label: "Capacidad", value: "600 ml" },
      { label: "Medidas", value: "Ø 6,5 x 21,5 cm. (sin tapa) y Ø 6,5 x 25 cm. (con tapa)" },
    ]);
  });

  it("normalizes common encoded spaces and diameter symbols", () => {
    expect(publicProductSpecifications({
      descripcion: "Medidas:&#160;&Oslash; 7 &times; 24,5 cm. Capacidad:&#xA0;750 ml.",
    })).toEqual([
      { label: "Capacidad", value: "750 ml" },
      { label: "Medidas", value: "Ø 7 × 24,5 cm" },
    ]);
  });

  it("leaves absent specifications absent", () => {
    expect(publicProductSpecifications({ descripcion: "Cilindro de plástico con tapa, manga y cordón." })).toEqual([]);
    expect(publicProductSpecifications({ descripcion: "Termo con doble pared y boquilla de seguridad." })).toEqual([]);
  });

  it("continues to reject conflicting dimensions and packaging values", () => {
    expect(publicProductSpecifications({ descripcion: "Medidas: 6 x 8 cm. Medidas: 7 x 9 cm." })).toEqual([]);
    expect(publicProductSpecifications({ descripcion: "Caja: 24 piezas. Medidas: Ø 7 x 24,5 cm." })).toEqual([]);
    expect(publicProductSpecifications({ descripcion: "Medidas del producto: Ø 7 x 24,5 cm. Caja: 24 piezas." }))
      .toEqual([{ label: "Medidas", value: "Ø 7 x 24,5 cm" }]);
  });
});

describe("public description text", () => {
  it("renders supplier spaces and supported measurement symbols as plain text", () => {
    expect(normalizePublicProductDescription("Medidas:&nbsp;&Oslash; 6,5 x 21,5 cm. y&#160;Ø 6,5 &times; 25 cm."))
      .toBe("Medidas: Ø 6,5 x 21,5 cm. y Ø 6,5 × 25 cm.");
    expect(normalizePublicProductDescription("A&#xA0;B\u00a0C\nD")).toBe("A B C\nD");
  });

  it("leaves markup as text", () => {
    expect(normalizePublicProductDescription("<b>Botella</b>&nbsp;600 ml"))
      .toBe("<b>Botella</b> 600 ml");
  });
});

describe("public product material", () => {
  it("preserves valid alternative material lists", () => {
    expect(publicProductMaterial({
      especificaciones_publicas: { material: "N/A", materiales: ["PET", "", "Acero", null] },
    })).toBe("PET, Acero");
  });
  it("uses the alternate material when the primary value is empty or invalid", () => {
    for (const material of ["", "  ", null, 42, "Por confirmar", "<invalid>"]) {
      expect(publicProductMaterial({
        especificaciones_publicas: { material, materiales: "Acero inoxidable" },
      })).toBe("Acero inoxidable");
    }
    expect(publicProductMaterial({
      especificaciones_publicas: { material: "PET", materiales: "Acero inoxidable" },
    })).toBe("PET");
  });
  it("reads an explicit product description label and gives curated values priority", () => {
    const descripcion = "Botella. Materiales:&nbsp;PET y polipropileno. Atención al manejo.";
    expect(publicProductMaterial({ descripcion })).toBe("PET y polipropileno");
    expect(publicProductMaterial({ descripcion, especificaciones_publicas: { material: "PET" } })).toBe("PET");
  });

  it("leaves missing, conflicting and packaging material unconfirmed", () => {
    expect(publicProductMaterial({ descripcion: "Botella de plástico." })).toBeNull();
    expect(publicProductMaterial({ descripcion: "Materiales: PET. Materiales: Acero." })).toBeNull();
    expect(publicProductMaterial({ descripcion: "Caja: 24 piezas. Materiales: cartón." })).toBeNull();
    expect(publicProductMaterial({ descripcion: "Caja: 24 piezas. Materiales del producto: PET." })).toBe("PET");
    expect(publicProductMaterial({ especificaciones_publicas: { material: "Por confirmar" } })).toBeNull();
  });
});
