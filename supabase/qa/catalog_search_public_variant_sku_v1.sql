-- Ejecutar únicamente en una base PostgreSQL local vacía llamada pe_catalog_sku_test.
-- psql -X -v ON_ERROR_STOP=1 -d pe_catalog_sku_test -f supabase/qa/catalog_search_public_variant_sku_v1.sql
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF current_database() <> 'pe_catalog_sku_test'
     OR (inet_server_addr() IS NOT NULL AND NOT (inet_server_addr() <<= '127.0.0.0/8'::inet OR inet_server_addr() = '::1'::inet))
     OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p','f')) THEN
    RAISE EXCEPTION 'Se requiere la base local vacía pe_catalog_sku_test';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
END
$guard$;

-- Datos sintéticos. El SKU mostrado proviene del contexto público, con sku_base nulo.
CREATE FUNCTION public.normalize_catalog_text(text) RETURNS text
LANGUAGE sql IMMUTABLE AS $fn$ SELECT lower(trim(coalesce($1, ''))) $fn$;
CREATE TABLE public.productos_publicos (
  id uuid PRIMARY KEY, id_interno text, sku_base text, categoria_principal text,
  datos_generales jsonb, imagenes jsonb, precio_desde_mxn numeric, updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.product_categories (id integer PRIMARY KEY, slug text, name text, is_active boolean);
CREATE TABLE public.product_category_assignments (producto_b2b_id uuid, category_id integer);
CREATE TABLE public.product_subcategories (id integer PRIMARY KEY, slug text, name text, is_active boolean);
CREATE TABLE public.product_subcategory_assignments (producto_b2b_id uuid, subcategory_id integer);
CREATE TABLE public.product_collections (id integer, slug text, is_active boolean);
CREATE TABLE public.product_collection_assignments (producto_b2b_id uuid, collection_id integer);
CREATE TABLE public.product_search_aliases (term text, expanded_terms text[], category_slug text, boost numeric, is_active boolean);
CREATE TABLE public.catalog_price_v2_releases (is_current boolean);
CREATE TABLE public.catalog_price_v2_current_prices (
  product_id uuid, public_price_status text, price_before_tax_mxn numeric,
  currency text, minimum_quantity integer, generation_id uuid
);
CREATE TABLE public.provider_raw_products (id uuid PRIMARY KEY, proveedor_id uuid, provider_sku text);
CREATE TABLE public.producto_proveedor_ofertas (
  id uuid PRIMARY KEY, proveedor_id uuid, provider_raw_product_id uuid, activo boolean,
  variant_sku text, color_nombre text, color_code text, modelo text, talla text, material text
);
CREATE TABLE public.producto_b2b_oferta_map (
  producto_b2b_id uuid, oferta_id uuid, proveedor_id uuid, is_primary boolean,
  match_score numeric, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.producto_proveedor_stock (oferta_id uuid PRIMARY KEY, disponibilidad text, cantidad integer);

INSERT INTO public.product_categories VALUES
  (1,'bebidas-termos-vasos','Bebidas',true), (2,'oficina','Oficina',true);
INSERT INTO public.product_subcategories VALUES
  (1,'botellas-cilindros','Botellas',true), (2,'vasos','Vasos',true);
INSERT INTO public.productos_publicos (id,id_interno,sku_base,categoria_principal,datos_generales,imagenes,precio_desde_mxn) VALUES
  ('84b25154-2f84-42e8-8cdb-7f90c39480c5','T538',NULL,'Regreso a Clases','{"nombre":"BOTELLA HAWAII - MAUI"}','[]',20),
  ('00000000-0000-0000-0000-000000000002','OTRO',NULL,'Bebidas','{"nombre":"Otra botella"}','[]',30);
INSERT INTO public.product_category_assignments VALUES
  ('84b25154-2f84-42e8-8cdb-7f90c39480c5',1), ('00000000-0000-0000-0000-000000000002',1);
INSERT INTO public.product_subcategory_assignments VALUES
  ('84b25154-2f84-42e8-8cdb-7f90c39480c5',1), ('00000000-0000-0000-0000-000000000002',1);
INSERT INTO public.provider_raw_products VALUES
  ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011','T538-T521'),
  ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000011','FP|PRIVATE');
INSERT INTO public.producto_proveedor_ofertas (id,proveedor_id,provider_raw_product_id,activo,variant_sku,color_code) VALUES
  ('00000000-0000-0000-0000-000000000020','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000010',true,'VAR-HAWAII','39050'),
  ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012',true,'VISIBLE-2',NULL),
  ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000010',false,'INACTIVO-9',NULL);
INSERT INTO public.producto_b2b_oferta_map (producto_b2b_id,oferta_id,proveedor_id,is_primary,match_score) VALUES
  ('84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000000020',NULL,true,1),
  ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000021',NULL,true,1),
  ('84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000000022',NULL,false,1),
  ('00000000-0000-0000-0000-000000000099','00000000-0000-0000-0000-000000000020',NULL,false,1);

\ir ../migrations/20261018120000_public_product_variant_context_v1.sql
\ir ../migrations/20261224090000_catalog_search_require_query_match_v1.sql

DO $before$
BEGIN
  IF EXISTS (SELECT 1 FROM public.catalog_search_products_v2('T538-T521','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros')) THEN
    RAISE EXCEPTION 'El caso previo no reprodujo el fallo';
  END IF;
  RAISE NOTICE 'PASS: fallo previo reproducido con SKU solo en la oferta pública';
END
$before$;

CREATE TEMP TABLE old_search_acl AS
SELECT proacl FROM pg_proc WHERE oid='public.catalog_search_products_v2(text,text,text,numeric,numeric,integer,integer,text)'::regprocedure;
\ir ../migrations/20261225160000_catalog_search_public_variant_sku_v1.sql

CREATE FUNCTION pg_temp.assert_true(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $assert$
BEGIN
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'PASS: %', label;
END
$assert$;

DO $after$
BEGIN
  PERFORM pg_temp.assert_true(
    (SELECT proacl IS NOT DISTINCT FROM (SELECT proacl FROM old_search_acl) FROM pg_proc
     WHERE oid='public.catalog_search_products_v2(text,text,text,numeric,numeric,integer,integer,text)'::regprocedure),
    'permisos del RPC conservados');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 AND bool_and(id='84b25154-2f84-42e8-8cdb-7f90c39480c5'::uuid)
     FROM public.catalog_search_products_v2('T538-T521','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros')),
    'SKU público con categoría y subcategoría devuelve solo la ficha');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 FROM public.catalog_search_products_v2('T538-T521')),
    'SKU público sin filtros');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 FROM public.catalog_search_products_v2('VAR-HAWAII','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros')),
    'SKU de variante distinto del SKU de origen');
  UPDATE public.producto_proveedor_ofertas SET variant_sku=NULL
    WHERE id='00000000-0000-0000-0000-000000000020';
  PERFORM pg_temp.assert_true
    ((SELECT count(*)=1 FROM public.catalog_search_products_v2('T538-T521','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros')),
     'SKU de origen cuando falta el SKU de variante');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=0 FROM public.catalog_search_products_v2('T538-T521','oficina',NULL,NULL,NULL,24,0,'botellas-cilindros'))
    AND (SELECT count(*)=0 FROM public.catalog_search_products_v2('T538-T521','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'vasos')),
    'las categorías y subcategorías siguen restringiendo el SKU');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 AND bool_and(id='00000000-0000-0000-0000-000000000002'::uuid)
     FROM public.catalog_search_products_v2('VISIBLE-2','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros')),
    'SKU de variante pública');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=0 FROM public.catalog_search_products_v2('FP|PRIVATE'))
    AND (SELECT count(*)=0 FROM public.catalog_search_products_v2('INACTIVO-9'))
    AND (SELECT count(*)=0 FROM public.catalog_search_products_v2('39050')),
    'el acceso nuevo excluye SKU interno de oferta, oferta inactiva y código de color');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 FROM public.catalog_search_products_v2('Hawaii','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros'))
    AND (SELECT count(*)=0 FROM public.catalog_search_products_v2('inexistente','bebidas-termos-vasos')),
    'la búsqueda textual y la intersección se conservan');
  PERFORM pg_temp.assert_true(
    (SELECT count(*)=1 AND min(total_count)=2 FROM public.catalog_search_products_v2('', 'bebidas-termos-vasos',NULL,NULL,NULL,1,1,'botellas-cilindros')),
    'paginación y total sin búsqueda');
END
$after$;

-- Regresión de concentración. Requiere una sesión local con permisos para track_functions.
-- Verifica el número de llamadas, independiente de la velocidad del equipo.
CREATE INDEX ON public.producto_b2b_oferta_map (producto_b2b_id);
INSERT INTO public.productos_publicos (id,id_interno,sku_base,categoria_principal,datos_generales,imagenes,precio_desde_mxn)
VALUES (md5('producto-concentrado')::uuid,'CONCENTRADO',NULL,'Bebidas','{"nombre":"Botella concentrada"}','[]',25);
INSERT INTO public.product_category_assignments VALUES (md5('producto-concentrado')::uuid,1);
INSERT INTO public.product_subcategory_assignments VALUES (md5('producto-concentrado')::uuid,1);
INSERT INTO public.provider_raw_products VALUES
  (md5('raw-concentrado')::uuid,md5('proveedor-concentrado')::uuid,'CONCENTRADO-SKU');

BEGIN;
SET LOCAL track_functions = 'all';
SET LOCAL statement_timeout = '30s';
DO $concentration$
DECLARE
  n integer;
  previous_n integer := 0;
  calls_before bigint;
  calls_after bigint;
  result_count bigint;
  started timestamptz;
  elapsed_ms numeric;
BEGIN
  FOREACH n IN ARRAY ARRAY[100,200,400,800,1600,2000] LOOP
    INSERT INTO public.producto_proveedor_ofertas
      (id,proveedor_id,provider_raw_product_id,activo,variant_sku)
    SELECT md5('oferta-concentrada-' || i)::uuid,md5('proveedor-concentrado')::uuid,
           md5('raw-concentrado')::uuid,true,'VAR-CONCENTRADA-' || i
    FROM generate_series(previous_n + 1,n) AS i;
    INSERT INTO public.producto_b2b_oferta_map
      (producto_b2b_id,oferta_id,proveedor_id,is_primary,match_score)
    SELECT md5('producto-concentrado')::uuid,md5('oferta-concentrada-' || i)::uuid,
           md5('proveedor-concentrado')::uuid,i=1,1
    FROM generate_series(previous_n + 1,n) AS i;

    SELECT coalesce((SELECT calls FROM pg_stat_xact_user_functions
      WHERE funcid='public.get_public_product_variant_context_v1(uuid)'::regprocedure),0) INTO calls_before;
    started := clock_timestamp();
    SELECT count(*) INTO result_count FROM public.catalog_search_products_v2(
      'CONCENTRADO-SKU','bebidas-termos-vasos',NULL,NULL,NULL,24,0,'botellas-cilindros');
    elapsed_ms := extract(epoch FROM clock_timestamp() - started) * 1000;
    SELECT coalesce((SELECT calls FROM pg_stat_xact_user_functions
      WHERE funcid='public.get_public_product_variant_context_v1(uuid)'::regprocedure),0) INTO calls_after;
    IF result_count <> 1 OR calls_after - calls_before <> 1 THEN
      RAISE EXCEPTION 'FAIL: % ofertas, % resultados, % llamadas de contexto',n,result_count,calls_after-calls_before;
    END IF;
    RAISE NOTICE 'PASS: % ofertas, % llamada de contexto, % ms',n,calls_after-calls_before,round(elapsed_ms,2);
    previous_n := n;
  END LOOP;
END
$concentration$;
COMMIT;
