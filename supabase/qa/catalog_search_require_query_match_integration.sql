-- Solo PostgreSQL local desechable. Crea una estructura sintética en una BD vacía.
-- Ejecutar con psql -X -v ON_ERROR_STOP=1 -d pe_catalog_search_test -f este_archivo.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF current_database() <> 'pe_catalog_search_test'
    OR to_regclass('public.productos_publicos') IS NOT NULL
    OR to_regclass('public.product_categories') IS NOT NULL THEN
    RAISE EXCEPTION 'Se requiere la base local vacía pe_catalog_search_test';
  END IF;
END
$guard$;

CREATE FUNCTION public.normalize_catalog_text(text) RETURNS text
LANGUAGE sql IMMUTABLE AS $fn$ SELECT lower(trim(coalesce($1, ''))) $fn$;
CREATE TABLE public.productos_publicos (
  id uuid, id_interno text, sku_base text, categoria_principal text,
  datos_generales jsonb, imagenes jsonb, precio_desde_mxn numeric
);
CREATE TABLE public.product_categories (id integer, slug text, name text, is_active boolean);
CREATE TABLE public.product_category_assignments (producto_b2b_id uuid, category_id integer);
CREATE TABLE public.product_subcategories (id integer, slug text, name text, is_active boolean);
CREATE TABLE public.product_subcategory_assignments (producto_b2b_id uuid, subcategory_id integer);
CREATE TABLE public.product_collections (id integer, slug text, is_active boolean);
CREATE TABLE public.product_collection_assignments (producto_b2b_id uuid, collection_id integer);
CREATE TABLE public.product_search_aliases (
  term text, expanded_terms text[], category_slug text, boost numeric, is_active boolean
);
CREATE TABLE public.catalog_price_v2_releases (is_current boolean);
CREATE TABLE public.catalog_price_v2_current_prices (
  product_id uuid, public_price_status text, price_before_tax_mxn numeric,
  currency text, minimum_quantity integer, generation_id uuid
);
INSERT INTO public.product_categories VALUES (1, 'bebidas', 'Bebidas', true), (2, 'oficina', 'Oficina', true);
INSERT INTO public.product_subcategories VALUES (1, 'botellas', 'Botellas', true);
INSERT INTO public.productos_publicos VALUES
  ('00000000-0000-0000-0000-000000000001', 'T538-T521', 'T538-T521', 'Bebidas', '{"nombre":"Hawaii Maui"}', '[]', 20),
  ('00000000-0000-0000-0000-000000000002', 'OTRO-2', 'OTRO-2', 'Bebidas', '{"nombre":"Botella dos"}', '[]', 30),
  ('00000000-0000-0000-0000-000000000003', 'OTRO-3', 'OTRO-3', 'Bebidas', '{"nombre":"Botella tres"}', '[]', 40),
  ('00000000-0000-0000-0000-000000000004', 'OF-1', 'OF-1', 'Oficina', '{"nombre":"Libreta"}', '[]', 50);
INSERT INTO public.product_category_assignments VALUES
  ('00000000-0000-0000-0000-000000000001', 1), ('00000000-0000-0000-0000-000000000002', 1),
  ('00000000-0000-0000-0000-000000000003', 1), ('00000000-0000-0000-0000-000000000004', 2);
INSERT INTO public.product_subcategory_assignments VALUES
  ('00000000-0000-0000-0000-000000000001', 1), ('00000000-0000-0000-0000-000000000002', 1),
  ('00000000-0000-0000-0000-000000000003', 1);

\ir ../migrations/20261014110000_catalog_search_products_canonical_visibility_v1.sql
DO $before$
BEGIN
  IF (SELECT count(*) FROM public.catalog_search_products_v2('T538-T521', 'bebidas', NULL, NULL, NULL, 24, 0, 'botellas')) <> 3 THEN
    RAISE EXCEPTION 'No se reprodujo la ampliación histórica';
  END IF;
END
$before$;

\ir ../migrations/20261224090000_catalog_search_require_query_match_v1.sql
DO $after$
BEGIN
  IF (SELECT count(*) FROM public.catalog_search_products_v2('T538-T521', 'bebidas', NULL, NULL, NULL, 24, 0, 'botellas')
      WHERE sku_base = 'T538-T521') <> 1
    OR (SELECT count(*) FROM public.catalog_search_products_v2('T538-T521')) <> 1
    OR (SELECT count(*) FROM public.catalog_search_products_v2('')) <> 4
    OR (SELECT count(*) FROM public.catalog_search_products_v2('T538-T521', 'bebidas', NULL, NULL, NULL, 24, 0, 'botellas')) <> 1
    OR (SELECT count(*) FROM public.catalog_search_products_v2('T538-T521', 'oficina')) <> 0
    OR (SELECT count(*) FROM public.catalog_search_products_v2('inexistente', 'bebidas')) <> 0
    OR (SELECT count(*) FROM public.catalog_search_products_v2('', 'bebidas', NULL, NULL, NULL, 24, 0, 'botellas')) <> 3 THEN
    RAISE EXCEPTION 'Falló la intersección de búsqueda y filtros';
  END IF;
  IF (SELECT count(*) FROM public.catalog_search_products_v2('', 'bebidas', NULL, NULL, NULL, 1, 1, 'botellas')
      WHERE total_count = 3) <> 1 THEN
    RAISE EXCEPTION 'Falló la paginación';
  END IF;
END
$after$;
