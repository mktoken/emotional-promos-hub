-- Public legacy variants can lack oferta_id. Resolve only exact, unique stored SKUs.
-- The returned SKU must already occur in the publicly visible product's variants.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_legacy_variant_context_v1(p_producto_b2b_id uuid)
RETURNS TABLE (
  producto_b2b_id uuid,
  oferta_id uuid,
  stored_variant_sku text,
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
  WITH contexts AS (
    SELECT c.*, o.variant_sku AS source_sku,
           count(*) OVER (PARTITION BY o.variant_sku) AS sku_offer_count
    FROM public.get_public_product_variant_context_v1(p_producto_b2b_id) c
    JOIN public.producto_proveedor_ofertas o ON o.id = c.oferta_id
  ), stored AS (
    SELECT v.value
    FROM public.productos_publicos p
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p.variantes::jsonb) = 'array'
           THEN p.variantes::jsonb ELSE '[]'::jsonb END
    ) AS v(value)
    WHERE p.id = p_producto_b2b_id
  ), links AS (
    SELECT c.oferta_id, c.source_sku
    FROM contexts c
    JOIN stored s ON s.value->>'sku_variante' = c.source_sku
                   OR s.value->>'clave_variante' = c.source_sku
    WHERE nullif(btrim(c.source_sku), '') IS NOT NULL
    GROUP BY c.oferta_id, c.source_sku, c.sku_offer_count
    HAVING c.sku_offer_count = 1 AND count(*) = 1
      AND bool_and(
        nullif(btrim(s.value->>'oferta_id'), '') IS NULL
        AND (nullif(btrim(s.value->>'sku_variante'), '') IS NULL
             OR s.value->>'sku_variante' = c.source_sku)
        AND (nullif(btrim(s.value->>'clave_variante'), '') IS NULL
             OR s.value->>'clave_variante' = c.source_sku)
        AND (nullif(btrim(s.value->>'color_code'), '') IS NULL
             OR s.value->>'color_code' = c.color_code)
      )
  )
  SELECT c.producto_b2b_id, c.oferta_id, l.source_sku,
         c.display_sku, c.sku_scope, c.variant_value, c.color_code,
         c.color_nombre, c.material, c.stock_status, c.stock_qty
  FROM contexts c
  LEFT JOIN links l ON l.oferta_id = c.oferta_id;
$function$;

REVOKE ALL ON FUNCTION public.get_public_legacy_variant_context_v1(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_legacy_variant_context_v1(uuid)
  TO anon, authenticated, service_role;

COMMIT;
