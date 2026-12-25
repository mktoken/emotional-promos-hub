import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ProductLookupPanel } from "./FormalQuoteEditor";
import type { Database } from "@/integrations/supabase/types";

type Item = Database["public"]["Tables"]["formal_quote_items"]["Row"];
const item = (personalizacion: Item["personalizacion"]) => ({
  clave_producto: "T538-T521", modelo_comercial: "Hawaii-Maui", personalizacion,
}) as Item;

describe("desvinculación inicial de partidas", () => {
  it("permite desvincular una línea histórica sin referencia de búsqueda", () => {
    const onUnlink = vi.fn();
    render(<ProductLookupPanel item={item({ producto_id: "84b25154-2f84-42e8-8cdb-7f90c39480c5", oferta_id: "offer" })}
      productRef={null} onApply={vi.fn()} onUnlink={onUnlink} />);
    fireEvent.click(screen.getByRole("button", { name: "Desvincular" }));
    expect(onUnlink).toHaveBeenCalledOnce();
  });

  it("no ofrece desvincular una partida manual sin identidad", () => {
    render(<ProductLookupPanel item={item({ label: "Con mi logo" })}
      productRef={null} onApply={vi.fn()} onUnlink={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Desvincular" })).toBeNull();
  });
});
