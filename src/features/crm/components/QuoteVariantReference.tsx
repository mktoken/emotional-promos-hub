import type { QuoteVariantIdentity } from "@/features/crm/lib/quote-variant-reference";

export function QuoteVariantReference({ variant }: { variant: QuoteVariantIdentity }) {
  if (!variant.offerId && !variant.reference && !variant.sku) return null;
  return (
    <div className="mt-1 space-y-0.5 break-words text-xs text-muted-foreground">
      {variant.reference && <p>Referencia de variante: {variant.reference}</p>}
      {variant.sku && <p>SKU de variante: {variant.sku}</p>}
      {variant.offerId && <p>Oferta: {variant.offerId}</p>}
    </div>
  );
}
