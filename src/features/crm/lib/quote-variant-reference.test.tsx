import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuoteVariantReference } from "@/features/crm/components/QuoteVariantReference";
import { parseArticulos } from "./cotizacion-format";
import { mapLeadArticulosToItems } from "./formal-quote-mapping";
import { readQuoteVariantIdentity } from "./quote-variant-reference";

const lines = [
  { producto_id: "84b25154-2f84-42e8-8cdb-7f90c39480c5", sku: "T538-T521", nombre: "Botella Hawaii-Maui",
    oferta_id: "00000000-0000-0000-0000-000000039294", referencia_variante: "39294",
    cantidad: 250, precio_unitario_estimado: 18, precio_unitario: 999, subtotal: 4500 },
  { producto_id: "84b25154-2f84-42e8-8cdb-7f90c39480c5", sku: "T538-T521", nombre: "Botella Hawaii-Maui",
    oferta_id: "00000000-0000-0000-0000-000000039057", referencia_variante: "39057",
    cantidad: 100, precio_unitario_estimado: 20, subtotal: 2000 },
];

describe("variantes en solicitud y cotización formal", () => {
  it("muestra referencias distintas sin inventar nombres de color y lee el precio estimado", () => {
    const parsed = parseArticulos(lines);
    render(<>{parsed.map((line, index) => <QuoteVariantReference key={index} variant={line.variant} />)}</>);
    expect(screen.getByText("Referencia de variante: 39294")).toBeInTheDocument();
    expect(screen.getByText("Referencia de variante: 39057")).toBeInTheDocument();
    expect(parsed.map((line) => line.precio_unitario)).toEqual([18, 20]);
  });

  it("conserva oferta, referencia, cantidad y precio al convertir cada línea", () => {
    const items = mapLeadArticulosToItems(lines);
    expect(items.map((item) => [item.clave_producto, item.cantidad, item.precio_unitario, item.subtotal]))
      .toEqual([["T538-T521", 250, 18, 4500], ["T538-T521", 100, 20, 2000]]);
    expect(items.map((item) => readQuoteVariantIdentity(item.personalizacion))).toEqual([
      { offerId: lines[0].oferta_id, reference: "39294", sku: null },
      { offerId: lines[1].oferta_id, reference: "39057", sku: null },
    ]);
    expect(items[0].personalizacion).toMatchObject({ precio_referencia_cliente: 18, producto_id: lines[0].producto_id });
  });

  it("mantiene compatibilidad con solicitudes antiguas sin referencia", () => {
    const line = { nombre: "Producto", cantidad: 2, precio_unitario: 12 };
    expect(parseArticulos([line])[0].precio_unitario).toBe(12);
    expect(mapLeadArticulosToItems([line])[0].precio_unitario).toBe(12);
    expect(readQuoteVariantIdentity(null)).toEqual({ offerId: null, reference: null, sku: null });
  });
});
