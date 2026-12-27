/** El stock mostrado es orientativo. El servidor vuelve a comprobarlo al enviar. */
export function stockShortfall(quantity: number, stock: number | null | undefined, status?: string): number {
  if (!Number.isSafeInteger(quantity) || quantity < 1 ||
      !Number.isSafeInteger(stock) || (stock ?? 0) <= 0 ||
      !["available", "disponible"].includes(status?.trim().toLowerCase() ?? "")) return 0;
  return Math.max(0, quantity - (stock as number));
}

/** Solo se reconoce la confirmación registrada por el servidor al recibir el pedido. */
export function readStockConfirmation(raw: Record<string, unknown>): string | null {
  if (raw.requiere_confirmacion_surtido !== true) return null;
  const shortfall = raw.cantidad_por_confirmar;
  const stock = raw.stock_disponible_al_solicitar;
  if (typeof shortfall === "number" && Number.isSafeInteger(shortfall) && shortfall > 0 &&
      typeof stock === "number" && Number.isSafeInteger(stock) && stock > 0) {
    return `Al recibir la solicitud había ${stock.toLocaleString("es-MX")} piezas disponibles. El surtido de ${shortfall.toLocaleString("es-MX")} piezas adicionales requiere confirmación.`;
  }
  return "El surtido solicitado requiere confirmación del asesor.";
}
