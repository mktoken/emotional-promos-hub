import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Index from "./Index";
import { QUOTE_CART_STORAGE_KEY } from "@/features/quotes/lib/quote-cart-storage";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks }));
vi.mock("@/components/home/HomeHeader", () => ({ default: () => null }));
vi.mock("@/components/LandingView", () => ({ default: () => null }));
vi.mock("@/components/CatalogView", () => ({ default: () => null }));
vi.mock("@/components/ProjectBriefView", () => ({ default: () => null }));
vi.mock("@/features/assistant/components/AssistantWidget", () => ({ default: () => null }));
vi.mock("@/components/ProductDetailView", () => ({
  default: ({ onAddToQuote }: { onAddToQuote: (item: unknown) => void }) => {
    const add = (reference: string) => onAddToQuote({
      productId: "84b25154-2f84-42e8-8cdb-7f90c39480c5",
      name: "Botella Hawaii-Maui", sku: "T538-T521", claveProducto: "T538-T521",
      color: { id: reference === "39050" ? "c1" : "c0", name: "Color por confirmar", hex: "#999999", stock: 10, imgAlt: "Botella" },
      variantReference: reference, variantOfferId: `00000000-0000-0000-0000-0000000${reference}`,
      variantIdentityRequired: true, quantity: 250, logoFormat: "none", hasVirtualSample: false,
    });
    return <><button onClick={() => add("39050")}>Segunda variante</button><button onClick={() => add("39294")}>Primera variante</button></>;
  },
}));

const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Index /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  mocks.rpc.mockReset().mockImplementation(async (name: string, args: { p_quantity: number }) => {
    if (name === "get_public_product_variant_context_v1") return { data: [
      { oferta_id: "00000000-0000-0000-0000-000000039050", stock_qty: 109, stock_status: "available" },
      { oferta_id: "00000000-0000-0000-0000-000000039294", stock_qty: 500, stock_status: "available" },
    ], error: null };
    if (name !== "get_public_product_price_quote") throw new Error("RPC inesperada");
    return { data: [{ public_price_status: "priced", price_before_tax_mxn: 20.4,
      minimum_quantity: 66, requested_quantity: args.p_quantity, is_valid_quantity: true, currency: "MXN" }], error: null };
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("recorrido de la solicitud", () => {
  it("restaura líneas distintas y cantidad, consulta precios nuevos y evita duplicados al recargar", async () => {
    let page = open("/?view=pdp");
    fireEvent.click(screen.getByRole("button", { name: "Segunda variante" }));
    await screen.findByText("Referencia de variante: 39050");
    page.unmount();
    page = open("/?view=pdp");
    fireEvent.click(screen.getByRole("button", { name: "Primera variante" }));
    await screen.findByText("Referencia de variante: 39294");
    page.unmount();
    page = open("/?view=pdp");
    fireEvent.click(screen.getByRole("button", { name: "Segunda variante" }));
    await screen.findByText("Referencia de variante: 39050");
    page.unmount();
    mocks.rpc.mockClear();
    page = open("/?view=cart");
    expect(screen.getByText("Referencia de variante: 39050")).toBeInTheDocument();
    expect(screen.getByText("Referencia de variante: 39294")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Botella Hawaii-Maui" })[0].closest("div.grid"))
      .toHaveClass("grid-cols-[4rem_minmax(0,1fr)]", "sm:grid-cols-[5rem_minmax(0,1fr)_auto]");
    const quantities = screen.getAllByRole("spinbutton", { name: "Cantidad" }) as HTMLInputElement[];
    expect(quantities.map((input) => input.value)).toEqual(["500", "250"]);
    await screen.findByText(/391 piezas adicionales requiere confirmación/);
    expect(mocks.rpc.mock.calls.filter(([name]) => name === "get_public_product_price_quote")).toHaveLength(2);
    expect(mocks.rpc.mock.calls.filter(([name]) => name === "get_public_product_variant_context_v1")).toHaveLength(1);
    expect(mocks.rpc).toHaveBeenCalledWith("get_public_product_price_quote", expect.objectContaining({ p_quantity: 500 }));
    expect(mocks.rpc).toHaveBeenCalledWith("get_public_product_price_quote", expect.objectContaining({ p_quantity: 250 }));
    expect(localStorage.getItem(QUOTE_CART_STORAGE_KEY)).not.toMatch(/price|pricing|contact|observation/i);
    fireEvent.change(quantities[1], { target: { value: "300" } });
    fireEvent.blur(quantities[1]);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith(
      "get_public_product_price_quote", expect.objectContaining({ p_quantity: 300 }),
    ));
    expect(JSON.parse(localStorage.getItem(QUOTE_CART_STORAGE_KEY)!).items[1].quantity).toBe(300);
    fireEvent.change(screen.getAllByRole("spinbutton", { name: "Cantidad" })[1], { target: { value: "0" } });
    fireEvent.blur(screen.getAllByRole("spinbutton", { name: "Cantidad" })[1]);
    expect(screen.getByRole("alert")).toHaveTextContent("Ingresa una cantidad");
    page.unmount();
  });
});
