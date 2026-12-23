-- CHK-BRAND-WEB-1 — authoritative public product-variant context
-- Read-only projection for legacy/standalone PDPs.
-- Does not modify products, offers, stock, pricing, or public visibility.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_product_variant_context_v1(
  p_producto_b2b_id uuid
)
RETURNS TABLE (
  producto_b2b_id uuid,
  oferta_id uuid,
  display_sku text,
  sku_scope text,
  variant_value text,
  color_code text,
  color_nombre text,
  material text,
  stock_status text,
  stock_qty integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    m.producto_b2b_id,
    m.oferta_id,
    CASE
      WHEN NULLIF(BTRIM(o.variant_sku), '') IS NOT NULL
        AND NOT (
          BTRIM(o.variant_sku) ILIKE 'FP|%'
          OR BTRIM(o.variant_sku) ILIKE 'CDO|%'
        )
        THEN NULLIF(BTRIM(o.variant_sku), '')
      WHEN NULLIF(BTRIM(rp.provider_sku), '') IS NOT NULL
        AND NOT (
          BTRIM(rp.provider_sku) ILIKE 'FP|%'
          OR BTRIM(rp.provider_sku) ILIKE 'CDO|%'
        )
        THEN NULLIF(BTRIM(rp.provider_sku), '')
      ELSE NULL::text
    END AS display_sku,
    CASE
      WHEN NULLIF(BTRIM(o.variant_sku), '') IS NOT NULL
        AND NOT (
          BTRIM(o.variant_sku) ILIKE 'FP|%'
          OR BTRIM(o.variant_sku) ILIKE 'CDO|%'
        )
        THEN 'VARIANT'
      WHEN NULLIF(BTRIM(rp.provider_sku), '') IS NOT NULL
        AND NOT (
          BTRIM(rp.provider_sku) ILIKE 'FP|%'
          OR BTRIM(rp.provider_sku) ILIKE 'CDO|%'
        )
        THEN 'PRODUCT'
      ELSE 'NONE'
    END AS sku_scope,
    COALESCE(
      NULLIF(BTRIM(o.color_nombre), ''),
      NULLIF(BTRIM(o.color_code), ''),
      NULLIF(BTRIM(o.modelo), ''),
      NULLIF(BTRIM(o.talla), '')
    ) AS variant_value,
    NULLIF(BTRIM(o.color_code), '') AS color_code,
    NULLIF(BTRIM(o.color_nombre), '') AS color_nombre,
    NULLIF(BTRIM(o.material), '') AS material,
    COALESCE(s.disponibilidad, 'consultar') AS stock_status,
    s.cantidad::integer AS stock_qty
  FROM public.producto_b2b_oferta_map m
  JOIN public.productos_publicos pp
    ON pp.id = m.producto_b2b_id
  JOIN public.producto_proveedor_ofertas o
    ON o.id = m.oferta_id
   AND o.activo = true
   AND (m.proveedor_id IS NULL OR m.proveedor_id = o.proveedor_id)
  JOIN public.provider_raw_products rp
    ON rp.id = o.provider_raw_product_id
   AND rp.proveedor_id = o.proveedor_id
  LEFT JOIN public.producto_proveedor_stock s
    ON s.oferta_id = o.id
  WHERE m.producto_b2b_id = p_producto_b2b_id
  ORDER BY
    m.is_primary DESC,
    m.match_score DESC NULLS LAST,
    m.created_at ASC,
    m.oferta_id ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_product_variant_context_v1(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_public_product_variant_context_v1(uuid)
  TO anon, authenticated, service_role;

COMMIT;
