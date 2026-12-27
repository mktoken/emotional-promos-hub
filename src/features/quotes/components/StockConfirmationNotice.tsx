import { stockShortfall } from "../lib/stock-confirmation";

export function StockConfirmationNotice({ quantity, stock, status }: {
  quantity: number;
  stock: number | null | undefined;
  status?: string;
}) {
  const shortfall = stockShortfall(quantity, stock, status);
  if (!shortfall) return null;
  return (
    <p role="status" className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
      La cantidad solicitada supera el stock indicado. El surtido de {shortfall.toLocaleString("es-MX")} piezas adicionales requiere confirmación del asesor.
    </p>
  );
}
