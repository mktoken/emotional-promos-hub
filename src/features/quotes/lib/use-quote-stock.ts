import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { QuoteSelectionItem } from "./quote-selection";

type Stock = { quantity: number | null; status?: string };
type Selection = [cartId: number, productId: string, offerId: string | null];

/** Consulta pública de solo lectura. Nunca se usa el almacenamiento local como autoridad. */
export function useQuoteStock(cart: QuoteSelectionItem[]): Record<number, Stock> {
  const key = useMemo(() => JSON.stringify(cart.map((item): Selection =>
    [item.cartId, item.productId, item.variantOfferId ?? null])), [cart]);
  const [result, setResult] = useState<{ key: string; stock: Record<number, Stock> } | null>(null);
  useEffect(() => {
    let active = true;
    const selections = JSON.parse(key) as Selection[];
    const products = [...new Set(selections.map(([, productId]) => productId))];
    if (!products.length) return () => { active = false; };
    void Promise.all(products.map(async (productId) => {
      try {
        const { data, error } = await supabase.rpc("get_public_product_variant_context_v1", {
          p_producto_b2b_id: productId,
        });
        return [productId, error || !Array.isArray(data) ? null : data] as const;
      } catch {
        return [productId, null] as const;
      }
    })).then((entries) => {
      if (!active) return;
      const byProduct = new Map(entries);
      const stock: Record<number, Stock> = {};
      for (const [cartId, productId, offerId] of selections) {
        const rows = byProduct.get(productId);
        // Un fallo de lectura conserva el último dato visual, sin inventar disponibilidad.
        if (!rows) continue;
        const matches = offerId ? rows.filter((row) => row.oferta_id === offerId) : rows;
        const match = matches.length === 1 ? matches[0] : null;
        stock[cartId] = { quantity: match?.stock_qty ?? null, status: match?.stock_status };
      }
      setResult({ key, stock });
    });
    return () => { active = false; };
  }, [key]);
  return result?.key === key ? result.stock : {};
}
