import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuoteSelectionItem } from "./quote-selection";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { useQuoteStock } from "./use-quote-stock";

const line = {
  cartId: 1, productId: "10000000-0000-4000-8000-000000000001",
  variantOfferId: "20000000-0000-4000-8000-000000000001",
  quantity: 405, color: { stock: 0 },
} as QuoteSelectionItem;

describe("consulta de stock de la solicitud", () => {
  beforeEach(() => rpc.mockReset());
  it("recupera el stock de la oferta exacta después de recargar y reutiliza la consulta al cambiar cantidad", async () => {
    rpc.mockResolvedValue({ data: [
      { oferta_id: "otra", stock_qty: 500, stock_status: "available" },
      { oferta_id: line.variantOfferId, stock_qty: 109, stock_status: "disponible" },
    ], error: null });
    const { result, rerender } = renderHook(({ cart }) => useQuoteStock(cart), { initialProps: { cart: [line] } });
    await waitFor(() => expect(result.current[1]).toEqual({ quantity: 109, status: "disponible" }));
    rerender({ cart: [{ ...line, quantity: 100 }] });
    expect(result.current[1].quantity).toBe(109);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_public_product_variant_context_v1", { p_producto_b2b_id: line.productId });
  });
  it("no asigna otra oferta cuando la identidad no coincide", async () => {
    rpc.mockResolvedValue({ data: [{ oferta_id: "otra", stock_qty: 500, stock_status: "available" }], error: null });
    const { result } = renderHook(() => useQuoteStock([line]));
    await waitFor(() => expect(result.current[1]).toEqual({ quantity: null, status: undefined }));
  });
  it("deja el dato sin confirmar cuando falla la lectura", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
    const { result } = renderHook(() => useQuoteStock([line]));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(result.current[1]).toBeUndefined();
  });
});
