import { describe, expect, it } from "vitest";
import { publicProductSpecifications } from "./public-product-specifications";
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
