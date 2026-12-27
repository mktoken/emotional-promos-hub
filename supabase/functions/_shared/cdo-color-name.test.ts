import { deepStrictEqual } from "node:assert/strict";
import { cdoColorFields } from "./cdo-color-name.ts";

Deno.test("CDO incluye el nombre literal resuelto", () => {
  deepStrictEqual(cdoColorFields({ name: " Azul " }), { color_nombre: "Azul" });
  deepStrictEqual(cdoColorFields({ nombre: "Rojo" }), { color_nombre: "Rojo" });
  deepStrictEqual(cdoColorFields({ id: 3 }, "Verde"), { color_nombre: "Verde" });
  deepStrictEqual(cdoColorFields("Rosa"), { color_nombre: "Rosa" });
});

Deno.test("CDO omite la columna si no hay un nombre fiable", () => {
  for (const color of [null, undefined, "", "  ", "[object Object]", { id: 3059 }, []]) {
    deepStrictEqual(cdoColorFields(color), {});
  }
  deepStrictEqual(cdoColorFields({ name: "[object Object]" }, "[object Object]"), {});
});
