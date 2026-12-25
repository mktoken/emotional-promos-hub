import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { FormalQuoteItemRow } from "@/features/crm/hooks/useFormalQuotes";
import type { SafeProductMatch } from "@/features/crm/lib/product-lookup";
import { mapLeadArticulosToItems } from "@/features/crm/lib/formal-quote-mapping";
import { ItemEditor } from "./FormalQuoteEditor";

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/features/crm/lib/product-lookup", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/crm/lib/product-lookup")>(),
  searchProductByClave: mocks.search,
}));

const A = "84b25154-2f84-42e8-8cdb-7f90c39480c5";
const B = "2e43d69f-5b79-45c6-9a73-d71f27dc2a02";
const offer = "00000000-0000-0000-0000-000000039294";
const product = (id: string): SafeProductMatch => ({
  source: "publico", ref_id: id, id_interno: id === A ? "INT-A" : "INT-B",
  sku_base: id === A ? "SKU-A" : "SKU-B", nombre: id === A ? "Producto A" : "Producto B",
  descripcion: null, imagen_url: null, color_default: null, categoria: null, unidad: "PZA",
  precio_desde_mxn: 25, has_scales: false, scales: [],
});
const linked = () => ({
  id: "line", formal_quote_id: "quote", position: 1, source: "CATALOG",
  product_ref_id: A, clave_producto: "SKU-A", modelo_comercial: "Producto A",
  cantidad: 250, unidad: "PZA", precio_unitario: 18, descuento_pct: 0, subtotal: 4500,
  setup_fee: 0, print_unit_price: 0, print_status: "sin_impresion",
  personalizacion: {
    producto_id: A, oferta_id: offer, referencia_variante: "39294", label: "Con mi logo",
    __product_ref: { source: "publico", ref_id: A, id_interno: "INT-A", sku_base: "SKU-A", scales: [] },
  },
}) as unknown as FormalQuoteItemRow;

function mount(item: FormalQuoteItemRow) {
  const onPatch = vi.fn(async (_patch: Partial<FormalQuoteItemRow>) => {});
  render(<ItemEditor item={item} onPatch={onPatch} onDelete={vi.fn()} />);
  return onPatch;
}
async function searchFor(id: string) {
  mocks.search.mockResolvedValue([product(id)]);
  fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
  await waitFor(() => expect(mocks.search).toHaveBeenCalled());
}

beforeEach(() => { mocks.search.mockReset(); });
afterEach(() => { vi.restoreAllMocks(); });

describe("identidad de la partida en el editor", () => {
  it("guarda el identificador y la clave nuevos al cambiar de producto", async () => {
    const onPatch = mount(linked());
    await searchFor(B);
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    const patch = onPatch.mock.calls[0][0];
    expect(patch).toMatchObject({ product_ref_id: B, clave_producto: "INT-B", precio_unitario: 25 });
    expect(patch.personalizacion).toMatchObject({ __product_ref: { source: "publico", ref_id: B }, producto_id: B });
    expect(patch.personalizacion).not.toHaveProperty("oferta_id");
  });

  it("no conserva la clave anterior cuando el nuevo resultado carece de clave", async () => {
    const onPatch = mount(linked());
    mocks.search.mockResolvedValue([{ ...product(B), id_interno: null, sku_base: null }]);
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    expect(onPatch.mock.calls[0][0]).toMatchObject({ product_ref_id: B, clave_producto: null });
  });

  it("mantiene separada la identidad de un producto B2B", async () => {
    const onPatch = mount(linked());
    mocks.search.mockResolvedValue([{ ...product(B), source: "b2b" }]);
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    const patch = onPatch.mock.calls[0][0];
    expect(patch.product_ref_id).toBe(B);
    expect(patch.personalizacion).toMatchObject({ __product_ref: { source: "b2b", ref_id: B } });
    expect(patch.personalizacion).not.toHaveProperty("producto_id");
    expect(patch.personalizacion).not.toHaveProperty("oferta_id");
  });

  it("permite desvincular cuando solo queda el identificador de columna", () => {
    const onPatch = mount({ ...linked(), personalizacion: { label: "Con mi logo" } });
    fireEvent.click(screen.getByRole("button", { name: "Desvincular" }));
    expect(onPatch).toHaveBeenCalledWith({
      product_ref_id: null, clave_producto: null, personalizacion: { label: "Con mi logo" },
    });
  });

  it("limpia columnas y referencias al desvincular", () => {
    const onPatch = mount(linked());
    fireEvent.click(screen.getByRole("button", { name: "Desvincular" }));
    expect(onPatch).toHaveBeenCalledWith({
      product_ref_id: null, clave_producto: null, personalizacion: { label: "Con mi logo" },
    });
  });

  it("conserva clave, oferta y precio al revincular el mismo producto", async () => {
    const onPatch = mount(linked());
    await searchFor(A);
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    const patch = onPatch.mock.calls[0][0];
    expect(patch).toMatchObject({ product_ref_id: A, clave_producto: "SKU-A" });
    expect(patch).not.toHaveProperty("precio_unitario");
    expect(patch.personalizacion).toMatchObject({ oferta_id: offer, referencia_variante: "39294" });
  });

  it("conserva la oferta y el precio históricos cuando falta producto_id en el JSON", async () => {
    const original = linked();
    const { producto_id: _missing, ...legacy } = original.personalizacion as Record<string, unknown>;
    const onPatch = mount({ ...original, personalizacion: legacy as FormalQuoteItemRow["personalizacion"] });
    await searchFor(A);
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    const patch = onPatch.mock.calls[0][0];
    expect(patch).toMatchObject({ product_ref_id: A, clave_producto: "SKU-A" });
    expect(patch).not.toHaveProperty("precio_unitario");
    expect(patch.personalizacion).toMatchObject({
      producto_id: A, oferta_id: offer, referencia_variante: "39294",
      __product_ref: { source: "publico", ref_id: A },
    });
  });

  it("descarta la variante si el identificador de columna contradice al vínculo", async () => {
    const onPatch = mount({ ...linked(), product_ref_id: B });
    await searchFor(A);
    await waitFor(() => expect(onPatch).toHaveBeenCalled());
    const patch = onPatch.mock.calls[0][0];
    expect(patch.product_ref_id).toBe(A);
    expect(patch.personalizacion).not.toHaveProperty("oferta_id");
  });

  it("avisa al cambiar cantidad de una oferta histórica sin vínculo de búsqueda", () => {
    const message = vi.spyOn(toast, "message").mockImplementation(() => 0);
    const onPatch = mount({ ...linked(), product_ref_id: null,
      personalizacion: { producto_id: A, oferta_id: offer, referencia_variante: "39294" } });
    const quantity = screen.getByText("Cantidad").parentElement!.querySelector("input")!;
    fireEvent.change(quantity, { target: { value: "300" } });
    fireEvent.blur(quantity, { target: { value: "300" } });
    expect(message).toHaveBeenCalledWith("Revisa el precio de la variante", expect.any(Object));
    expect(onPatch).toHaveBeenCalledWith({ cantidad: 300 });
  });

  it("persiste el identificador de la línea creada desde un lead", () => {
    const [line] = mapLeadArticulosToItems([{ producto_id: A, sku: "SKU-A", cantidad: 250 }]);
    expect(line).toMatchObject({ product_ref_id: A, clave_producto: "SKU-A" });
  });
});
