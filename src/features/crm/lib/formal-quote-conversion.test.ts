import { describe, expect, it, vi } from "vitest";
import { convertLeadToFormalQuote } from "./formal-quote-conversion";

const lead = {
  id: "10000000-0000-4000-8000-000000000001",
  datos_cliente: { nombre: "Cliente QA" },
  articulos_cotizados: [{
    producto_id: "20000000-0000-4000-8000-000000000001",
    oferta_id: "30000000-0000-4000-8000-000000000001",
    referencia_variante: "Azul",
    nombre: "Bolígrafo QA",
    cantidad: 405,
    precio_unitario_estimado: 3.71,
    requiere_confirmacion_surtido: true,
    stock_disponible_al_solicitar: 109,
    cantidad_por_confirmar: 296,
  }],
};
const quoteId = "40000000-0000-4000-8000-000000000001";

describe("conversión de solicitud a cotización formal", () => {
  it("envía una sola operación con la solicitud y las partidas mapeadas", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { id: quoteId, created: true }, error: null });
    await expect(convertLeadToFormalQuote(lead, invoke)).resolves.toEqual({ id: quoteId, created: true });
    expect(invoke).toHaveBeenCalledTimes(1);
    const args = invoke.mock.calls[0][0];
    expect(args.p_lead_id).toBe(lead.id);
    expect(args.p_expected_snapshot).toEqual({
      datos_cliente: lead.datos_cliente, articulos_cotizados: lead.articulos_cotizados,
    });
    expect(args.p_items).toHaveLength(1);
    expect(args.p_items[0]).toMatchObject({
      position: 1, cantidad: 405, precio_unitario: 3.71, subtotal: 1502.55,
      personalizacion: { oferta_id: lead.articulos_cotizados[0].oferta_id, referencia_variante: "Azul" },
    });
    expect(args.p_items[0].notes_internal).toContain("296");
  });

  it("acepta una cotización existente devuelta por el servidor", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { id: quoteId, created: false }, error: null });
    await expect(convertLeadToFormalQuote(lead, invoke)).resolves.toEqual({ id: quoteId, created: false });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("propaga el fallo sin reintentar", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: null, error: { message: "formal_quote_lead_changed" } });
    await expect(convertLeadToFormalQuote(lead, invoke)).rejects.toThrow("La solicitud cambió");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("no llama al servidor si faltan partidas", async () => {
    const invoke = vi.fn();
    await expect(convertLeadToFormalQuote({ ...lead, articulos_cotizados: [] }, invoke)).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("ante un error de transporte pide verificar antes de repetir", async () => {
    const invoke = vi.fn().mockRejectedValue(new Error("timeout"));
    await expect(convertLeadToFormalQuote(lead, invoke)).rejects.toThrow("revisa si la cotización existe");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("rechaza una respuesta incompleta sin reintentar", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { created: true }, error: null });
    await expect(convertLeadToFormalQuote(lead, invoke)).rejects.toThrow("respuesta");
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
