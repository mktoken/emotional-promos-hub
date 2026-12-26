import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StockConfirmationNotice } from "../components/StockConfirmationNotice";
import { readStockConfirmation, stockShortfall } from "./stock-confirmation";
import { parseArticulos } from "@/features/crm/lib/cotizacion-format";
import { mapLeadArticulosToItems } from "@/features/crm/lib/formal-quote-mapping";

describe("confirmación de surtido", () => {
  it("avisa solo cuando la cantidad supera un stock positivo y disponible", () => {
    expect(stockShortfall(405, 109, "disponible")).toBe(296);
    expect(stockShortfall(109, 109, "available")).toBe(0);
    expect(stockShortfall(50, 109, "available")).toBe(0);
    for (const [stock, status] of [[0, "available"], [null, "available"], [109, "consultar"], [109, "agotado"]] as const) {
      expect(stockShortfall(405, stock, status)).toBe(0);
    }
    expect(stockShortfall(1.5, 1, "available")).toBe(0);
    expect(stockShortfall(405, 109, " AVAILABLE ")).toBe(296);
  });

  it("muestra el aviso sin prometer entrega y lo retira al ajustar la cantidad", () => {
    const { rerender } = render(<StockConfirmationNotice quantity={405} stock={109} status="available" />);
    expect(screen.getByRole("status")).toHaveTextContent("296 piezas adicionales requiere confirmación");
    rerender(<StockConfirmationNotice quantity={100} stock={109} status="available" />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("conserva la nota del servidor en el CRM y en la partida formal interna", () => {
    const line = { nombre: "Vivid", cantidad: 405, stock_disponible_al_solicitar: 109,
      cantidad_por_confirmar: 296, requiere_confirmacion_surtido: true };
    const message = readStockConfirmation(line);
    expect(message).toContain("296 piezas adicionales");
    expect(parseArticulos([line])[0].stockConfirmation).toBe(message);
    expect(mapLeadArticulosToItems([line])[0]).toMatchObject({ notes_internal: message, notes: null });
    expect(readStockConfirmation({ ...line, requiere_confirmacion_surtido: false })).toBeNull();
    expect(readStockConfirmation({ requiere_confirmacion_surtido: "true" })).toBeNull();
    expect(readStockConfirmation({ requiere_confirmacion_surtido: true })).toContain("confirmación del asesor");
    expect(mapLeadArticulosToItems([{ nombre: "Antiguo", cantidad: 1 }])[0].notes_internal).toBeNull();
  });
});
