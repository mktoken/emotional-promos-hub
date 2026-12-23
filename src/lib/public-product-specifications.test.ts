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
