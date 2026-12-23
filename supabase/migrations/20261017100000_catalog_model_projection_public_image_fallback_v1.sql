-- CHK-CATALOG-IMAGE-FIX-03
-- Add the public product image array as a representative-image fallback.
-- The existing projection logic remains the authority for identity, ranking,
-- variants, prices, MOQ, stock, categories, and publication eligibility.

BEGIN;

DO $preflight$
BEGIN
  IF to_regprocedure('public.catalog_search_model_projection_v1(text,text,text,numeric,numeric,integer,integer,text,text,text,integer,integer)') IS NULL
     AND to_regprocedure('public.catalog_search_model_projection_v1_base_20261017(text,text,text,numeric,numeric,integer,integer,text,text,text,integer,integer)') IS NULL THEN
    RAISE EXCEPTION 'catalog image fallback blocked: search projection function is missing';
  END IF;

  IF to_regprocedure('public.get_model_projection_detail_v1(text,text)') IS NULL
     AND to_regprocedure('public.get_model_projection_detail_v1_base_20261017(text,text)') IS NULL THEN
    RAISE EXCEPTION 'catalog image fallback blocked: detail projection function is missing';
  END IF;

  IF to_regprocedure('public.catalog_search_model_projection_v1(text,text,text,numeric,numeric,integer,integer,text,text,text,integer,integer)') IS NOT NULL
     AND to_regprocedure('public.catalog_search_model_projection_v1_base_20261017(text,text,text,numeric,numeric,integer,integer,text,text,text,integer,integer)') IS NULL THEN
    ALTER FUNCTION public.catalog_search_model_projection_v1(
      text, text, text, numeric, numeric, integer, integer, text, text, text, integer, integer
    ) RENAME TO catalog_search_model_projection_v1_base_20261017;
  END IF;

  IF to_regprocedure('public.get_model_projection_detail_v1(text,text)') IS NOT NULL
     AND to_regprocedure('public.get_model_projection_detail_v1_base_20261017(text,text)') IS NULL THEN
    ALTER FUNCTION public.get_model_projection_detail_v1(text, text)
      RENAME TO get_model_projection_detail_v1_base_20261017;
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.catalog_search_model_projection_v1(
  p_query text DEFAULT NULL,
  p_category_slug text DEFAULT NULL,
  p_collection_slug text DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_min_moq integer DEFAULT NULL,
  p_max_moq integer DEFAULT NULL,
  p_color text DEFAULT NULL,
  p_material text DEFAULT NULL,
  p_availability text DEFAULT NULL,
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  result_grain text,
  result_id uuid,
  model_id uuid,
  model_key text,
  canonical_model_name text,
  default_producto_b2b_id uuid,
  selected_variant_sku text,
  selected_variant_value text,
  eligible_variant_count integer,
  variants jsonb,
  representative_image jsonb,
  card_price jsonb,
  card_moq integer,
  availability text,
  category jsonb,
  search_match jsonb,
  projection_version text,
  relevance numeric,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    base.result_grain,
    base.result_id,
    base.model_id,
    base.model_key,
    base.canonical_model_name,
    base.default_producto_b2b_id,
    base.selected_variant_sku,
    base.selected_variant_value,
    base.eligible_variant_count,
    base.variants,
    CASE
      WHEN pp.imagenes IS NOT NULL
        AND pp.imagenes <> 'null'::jsonb
        AND pp.imagenes <> '[]'::jsonb
        AND pp.imagenes <> '{}'::jsonb
        THEN COALESCE(base.representative_image, '{}'::jsonb)
          || jsonb_build_object(
          'public_fallback', jsonb_build_object(
            'value', pp.imagenes,
            'source', 'productos_publicos',
            'role', 'PUBLIC_RUNTIME_ALTERNATIVE',
            'status', 'UNVERIFIED'
          ),
          'ordered_sources', jsonb_build_array(base.representative_image, pp.imagenes)
        )
      ELSE base.representative_image
    END AS representative_image,
    base.card_price,
    base.card_moq,
    base.availability,
    base.category,
    base.search_match,
    base.projection_version,
    base.relevance,
    base.total_count
  FROM public.catalog_search_model_projection_v1_base_20261017(
    p_query,
    p_category_slug,
    p_collection_slug,
    p_min_price,
    p_max_price,
    p_min_moq,
    p_max_moq,
    p_color,
    p_material,
    p_availability,
    p_limit,
    p_offset
  ) AS base
  LEFT JOIN public.productos_publicos AS pp
    ON pp.id = base.default_producto_b2b_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_model_projection_detail_v1(
  p_model_key text,
  p_variant_sku text DEFAULT NULL
)
RETURNS TABLE (
  result_grain text,
  result_id uuid,
  model_id uuid,
  model_key text,
  canonical_model_name text,
  projection_readiness text,
  default_producto_b2b_id uuid,
  selected_variant_sku text,
  selected_variant_value text,
  eligible_variant_count integer,
  variants jsonb,
  representative_image jsonb,
  card_price jsonb,
  card_moq integer,
  availability text,
  category jsonb,
  search_match jsonb,
  projection_version text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    base.result_grain,
    base.result_id,
    base.model_id,
    base.model_key,
    base.canonical_model_name,
    base.projection_readiness,
    base.default_producto_b2b_id,
    base.selected_variant_sku,
    base.selected_variant_value,
    base.eligible_variant_count,
    base.variants,
    CASE
      WHEN pp.imagenes IS NOT NULL
        AND pp.imagenes <> 'null'::jsonb
        AND pp.imagenes <> '[]'::jsonb
        AND pp.imagenes <> '{}'::jsonb
        THEN COALESCE(base.representative_image, '{}'::jsonb)
          || jsonb_build_object(
          'public_fallback', jsonb_build_object(
            'value', pp.imagenes,
            'source', 'productos_publicos',
            'role', 'PUBLIC_RUNTIME_ALTERNATIVE',
            'status', 'UNVERIFIED'
          ),
          'ordered_sources', jsonb_build_array(base.representative_image, pp.imagenes)
        )
      ELSE base.representative_image
    END AS representative_image,
    base.card_price,
    base.card_moq,
    base.availability,
    base.category,
    base.search_match,
    base.projection_version
  FROM public.get_model_projection_detail_v1_base_20261017(
    p_model_key,
    p_variant_sku
  ) AS base
  LEFT JOIN public.productos_publicos AS pp
    ON pp.id = base.default_producto_b2b_id;
$function$;

REVOKE ALL ON FUNCTION public.catalog_search_model_projection_v1_base_20261017(
  text, text, text, numeric, numeric, integer, integer, text, text, text, integer, integer
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_model_projection_detail_v1_base_20261017(text, text)
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.catalog_search_model_projection_v1(
  text, text, text, numeric, numeric, integer, integer, text, text, text, integer, integer
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.catalog_search_model_projection_v1(
  text, text, text, numeric, numeric, integer, integer, text, text, text, integer, integer
) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_model_projection_detail_v1(text, text)
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_model_projection_detail_v1(text, text)
  TO anon, authenticated, service_role;

COMMIT;
