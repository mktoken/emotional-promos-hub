import { act, cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CatalogView from "./CatalogView";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks }));

const product = {
  id: "84b25154-2f84-42e8-8cdb-7f90c39480c5", id_interno: "T538-T521",
  sku_base: "T538-T521", nombre: 'BOTELLA "HAWAII - MAUI"', descripcion: "",
  imagenes: [], precio_desde_mxn: 20.4, public_price_status: "priced", currency: "MXN",
  minimum_quantity: 66, categoria_slug: "bebidas-termos-vasos", categoria_nombre: "Bebidas",
  subcategoria_slug: "botellas-cilindros", subcategoria_nombre: "Botellas", relevance: 80, total_count: 48,
};

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.from.mockImplementation((table: string) => {
    const data = table === "product_categories"
      ? [{ id: "cat", name: "Bebidas", slug: "bebidas-termos-vasos", sort_order: 1 }]
      : [];
    return {
      data, error: null, select() { return this; }, eq() { return this; }, order() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
    };
  });
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "get_catalog_subcategories_with_counts") return { data: [{
      category_slug: "bebidas-termos-vasos", category_name: "Bebidas",
      subcategory_slug: "botellas-cilindros", subcategory_name: "Botellas", product_count: 23,
    }], error: null };
    if (name === "catalog_search_products_v2") return { data: [product], error: null };
    return { data: null, error: { message: "projection unavailable" } };
  });
});
afterEach(cleanup);

describe("búsqueda y filtros del catálogo", () => {
  it("ignora respuestas antiguas cuando cambia la subcategoría", async () => {
    let finishOld!: (value: { data: unknown[]; error: null }) => void;
    const old = new Promise<{ data: unknown[]; error: null }>((resolve) => { finishOld = resolve; });
    mocks.rpc.mockImplementation(async (name: string, args: { p_subcategory_slug?: string | null }) => {
      if (name === "get_catalog_subcategories_with_counts") return { data: [{
        category_slug: "bebidas-termos-vasos", category_name: "Bebidas",
        subcategory_slug: "botellas-cilindros", subcategory_name: "Botellas", product_count: 23,
      }], error: null };
      if (name === "catalog_search_products_v2") return args.p_subcategory_slug ? { data: [product], error: null } : old;
      return { data: null, error: { message: "projection unavailable" } };
    });
    render(<MemoryRouter initialEntries={["/?view=catalog&q=T538-T521&category=bebidas-termos-vasos"]}>
      <CatalogView onViewChange={vi.fn()} onOpenProduct={vi.fn()} />
    </MemoryRouter>);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("catalog_search_products_v2", expect.objectContaining({ p_subcategory_slug: null })));
    fireEvent.click(await screen.findByRole("button", { name: "Botellas (23)" }));
    await screen.findByRole("heading", { name: /BOTELLA "HAWAII - MAUI"/ });
    await act(async () => { finishOld({ data: [{ ...product, nombre: "Resultado anterior" }], error: null }); });
    expect(screen.queryByRole("heading", { name: "Resultado anterior" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /BOTELLA "HAWAII - MAUI"/ })).toBeInTheDocument();
  });

  it("envía búsqueda, categoría, subcategoría y página en la misma consulta", async () => {
    render(<MemoryRouter initialEntries={["/?view=catalog&q=T538-T521&category=bebidas-termos-vasos&subcategory=botellas-cilindros&page=2"]}>
      <CatalogView onViewChange={vi.fn()} onOpenProduct={vi.fn()} />
    </MemoryRouter>);
    await screen.findByRole("heading", { name: /BOTELLA "HAWAII - MAUI"/ });
    expect(mocks.rpc).toHaveBeenCalledWith("catalog_search_products_v2", expect.objectContaining({
      p_query: "T538-T521", p_category_slug: "bebidas-termos-vasos",
      p_subcategory_slug: "botellas-cilindros", p_limit: 24, p_offset: 24,
    }));
    expect(screen.getAllByText(/Página 2 de 2/).length).toBeGreaterThan(0);
  });

  it("conserva la búsqueda y reinicia la página al elegir una subcategoría", async () => {
    render(<MemoryRouter initialEntries={["/?view=catalog&q=T538-T521&category=bebidas-termos-vasos&page=2"]}>
      <CatalogView onViewChange={vi.fn()} onOpenProduct={vi.fn()} />
    </MemoryRouter>);
    const subcategory = await screen.findByRole("button", { name: "Botellas (23)" });
    fireEvent.click(subcategory);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("catalog_search_products_v2", expect.objectContaining({
      p_query: "T538-T521", p_category_slug: "bebidas-termos-vasos",
      p_subcategory_slug: "botellas-cilindros", p_offset: 0,
    })));
  });
});
