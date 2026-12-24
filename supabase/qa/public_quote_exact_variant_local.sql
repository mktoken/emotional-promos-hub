-- Solo para una base vacía, local y desechable llamada pe_quote_variant_test.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF current_database() <> 'pe_quote_variant_test' OR inet_server_addr() IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p','f')) THEN
    RAISE EXCEPTION 'Se requiere una base local vacía pe_quote_variant_test';
  END IF;
END
$guard$;

CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;

CREATE TABLE public.productos_publicos (
  id uuid PRIMARY KEY, id_interno text, sku_base text, datos_generales jsonb,
  categoria_principal text, updated_at timestamptz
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
CREATE TABLE public.catalog_product_models (id uuid PRIMARY KEY, model_key text, status text);
CREATE TABLE public.catalog_product_model_members (
  model_id uuid, producto_b2b_id uuid, oferta_id uuid, variant_label text, membership_status text
);
CREATE TABLE public.cotizaciones_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), datos_cliente jsonb, articulos_cotizados jsonb,
  total_estimado numeric, estado_cotizacion text, assigned_to uuid, public_request_id uuid UNIQUE,
  public_request_fingerprint text, public_submission boolean, public_email_hash text,
  public_phone_hash text, created_at timestamptz DEFAULT now()
);

-- Oráculo sintético de precio con la misma firma. No reproduce reglas comerciales.
CREATE FUNCTION public.get_public_product_price_quote(uuid, integer)
RETURNS TABLE (public_price_status text, price_before_tax_mxn numeric, currency text,
  minimum_quantity integer, pricing_generation_id uuid, requested_quantity integer, is_valid_quantity boolean)
LANGUAGE sql STABLE AS $price$
  SELECT 'priced'::text, CASE WHEN $2 >= 200 THEN 18::numeric ELSE 20::numeric END,
    'MXN'::text, 66, '00000000-0000-0000-0000-000000000010'::uuid, $2, $2 >= 66
$price$;

\ir ../migrations/20261018120000_public_product_variant_context_v1.sql
\ir ../migrations/20260917090000_persist_quote_item_observations.sql
REVOKE ALL ON FUNCTION public.submit_public_quote_request(uuid,jsonb,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_quote_request(uuid,jsonb,text,jsonb) TO anon, authenticated;
CREATE TEMP TABLE old_acl AS
  SELECT proacl FROM pg_proc WHERE oid = 'public.submit_public_quote_request(uuid,jsonb,text,jsonb)'::regprocedure;

INSERT INTO public.productos_publicos VALUES
 ('84b25154-2f84-42e8-8cdb-7f90c39480c5','T538','T538-T521','{"nombre":"Botella Hawaii-Maui","clave_producto":"T538-T521"}','Bebidas',now()),
 ('00000000-0000-0000-0000-000000000002','OTHER','OTHER','{"nombre":"Otro"}','Otros',now());
INSERT INTO public.provider_raw_products VALUES
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','T538-T521');
INSERT INTO public.producto_proveedor_ofertas VALUES
 ('00000000-0000-0000-0000-000000039294','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003',true,NULL,NULL,'39294','T538',NULL,'PET'),
 ('00000000-0000-0000-0000-000000039057','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003',true,NULL,'Verde manzana','39057','T538',NULL,'PET'),
 ('00000000-0000-0000-0000-000000000099','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003',true,'OTHER-SKU','Otro','99',NULL,NULL,'Metal');
INSERT INTO public.producto_b2b_oferta_map (producto_b2b_id,oferta_id,proveedor_id,is_primary,match_score) VALUES
 ('84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000039294',NULL,true,1),
 ('84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000039057',NULL,false,1),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000099',NULL,true,1);
INSERT INTO public.producto_proveedor_stock VALUES
 ('00000000-0000-0000-0000-000000039294','available',14),
 ('00000000-0000-0000-0000-000000039057','available',22);
INSERT INTO public.catalog_product_models VALUES ('00000000-0000-0000-0000-000000000005','TEST','APPROVED');
INSERT INTO public.catalog_product_model_members VALUES
 ('00000000-0000-0000-0000-000000000005','84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000039294','39294','CONFIRMED'),
 ('00000000-0000-0000-0000-000000000005','84b25154-2f84-42e8-8cdb-7f90c39480c5','00000000-0000-0000-0000-000000039057','39057','CONFIRMED');

CREATE FUNCTION pg_temp.assert_true(ok boolean, description text) RETURNS void LANGUAGE plpgsql AS $assert$
BEGIN
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %', description; END IF;
  RAISE NOTICE 'PASS: %', description;
END
$assert$;

DO $before$
DECLARE r record; lines jsonb;
BEGIN
  SELECT * INTO r FROM public.submit_public_quote_request(
    '00000000-0000-0000-0000-000000000101',
    '{"name":"Prueba","company":"Empresa","email":"test@example.test","phone":"5512345678"}',
    'individual',
    '[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":250,"variant_offer_id":"00000000-0000-0000-0000-000000039294"},{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"00000000-0000-0000-0000-000000039057"}]');
  SELECT articulos_cotizados INTO lines FROM public.cotizaciones_leads WHERE id = r.quote_id;
  PERFORM pg_temp.assert_true(jsonb_array_length(lines)=2 AND NOT ((lines->0) ? 'oferta_id'),
    'contrato anterior omite identidad de oferta');
END
$before$;

\ir ../migrations/20261224100000_public_quote_exact_variant_v1.sql

DO $after$
DECLARE
  contact jsonb := '{"name":"Prueba","company":"Empresa","email":"test@example.test","phone":"5512345678"}';
  items jsonb := '[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":250,"variant_offer_id":"00000000-0000-0000-0000-000000039294","price":999},{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"00000000-0000-0000-0000-000000039057"}]';
  r record; replay record; lines jsonb; total numeric; n integer; bad jsonb; expected text;
BEGIN
  PERFORM pg_temp.assert_true(
    (SELECT proacl IS NOT DISTINCT FROM (SELECT proacl FROM old_acl) FROM pg_proc
     WHERE oid='public.submit_public_quote_request(uuid,jsonb,text,jsonb)'::regprocedure),
    'permisos del RPC de cotización conservados');
  PERFORM pg_temp.assert_true(
    (SELECT oferta_id FROM public.get_public_model_variant_offer_identity_v1(
      'TEST','84b25154-2f84-42e8-8cdb-7f90c39480c5','T538-T521','39057')) =
      '00000000-0000-0000-0000-000000039057'::uuid,
    'resolución por pertenencia confirmada al modelo');
  PERFORM pg_temp.assert_true(
    (SELECT count(*) FROM public.get_public_model_variant_offer_identity_v1(
      'TEST','84b25154-2f84-42e8-8cdb-7f90c39480c5','T538-T521','no existe')) = 0,
    'no se inventa oferta para una fila no coincidente');
  SELECT * INTO r FROM public.submit_public_quote_request('00000000-0000-0000-0000-000000000102',contact,'individual',items);
  SELECT articulos_cotizados, total_estimado INTO lines,total FROM public.cotizaciones_leads WHERE id=r.quote_id;
  PERFORM pg_temp.assert_true(r.reused=false AND r.item_count=2 AND jsonb_array_length(lines)=2,'dos líneas independientes');
  PERFORM pg_temp.assert_true(lines->0->>'oferta_id'='00000000-0000-0000-0000-000000039294'
    AND lines->1->>'oferta_id'='00000000-0000-0000-0000-000000039057'
    AND lines->0->>'referencia_variante'='39294' AND lines->1->>'referencia_variante'='39057',
    'identidad y referencia de cada oferta conservadas');
  PERFORM pg_temp.assert_true(lines->0->>'producto_id'='84b25154-2f84-42e8-8cdb-7f90c39480c5'
    AND lines->0->>'sku'='T538-T521' AND (lines->0->>'cantidad')::integer=250
    AND (lines->1->>'cantidad')::integer=100 AND (lines->0->>'precio_unitario_estimado')::numeric=18
    AND (lines->1->>'precio_unitario_estimado')::numeric=20 AND total=6500,
    'producto, SKU, cantidades y precio del servidor conservados');
  PERFORM pg_temp.assert_true(lines->0->>'color' IS NULL AND lines->1->>'color'='Verde manzana',
    'código numérico separado de nombre comercial');
  SELECT * INTO replay FROM public.submit_public_quote_request('00000000-0000-0000-0000-000000000102',contact,'individual',items);
  PERFORM pg_temp.assert_true(replay.reused AND replay.quote_id=r.quote_id,'reintento idempotente');

  FOR bad, expected IN
    SELECT * FROM (VALUES
      ('[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100}]'::jsonb,'variant_selection_required'),
      ('[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"00000000-0000-0000-0000-000000000099"}]'::jsonb,'variant_not_available'),
      ('[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"39057"}]'::jsonb,'invalid_variant_offer_id')
    ) AS cases(payload, message)
  LOOP
    BEGIN
      PERFORM public.submit_public_quote_request('00000000-0000-0000-0000-000000000103',contact,'individual',bad);
      RAISE EXCEPTION 'FAIL: se aceptó %', expected;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM <> expected THEN RAISE; END IF;
      RAISE NOTICE 'PASS: rechazo %', expected;
    END;
  END LOOP;
  BEGIN
    PERFORM public.submit_public_quote_request('00000000-0000-0000-0000-000000000102',contact,'individual',
      jsonb_set(items, '{0,quantity}', '300'));
    RAISE EXCEPTION 'FAIL: se aceptó una llave con otro contenido';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'idempotency_key_conflict' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: conflicto de idempotencia rechazado';
  END;
  UPDATE public.producto_proveedor_ofertas SET activo=false WHERE id='00000000-0000-0000-0000-000000039057';
  PERFORM pg_temp.assert_true(
    (SELECT count(*) FROM public.get_public_model_variant_offer_identity_v1(
      'TEST','84b25154-2f84-42e8-8cdb-7f90c39480c5','T538-T521','39057'))=0,
    'oferta inactiva no se resuelve');
  BEGIN
    PERFORM public.submit_public_quote_request('00000000-0000-0000-0000-000000000103',contact,'individual',
      '[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"00000000-0000-0000-0000-000000039057"}]');
    RAISE EXCEPTION 'FAIL: se aceptó una oferta inactiva';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'variant_not_available' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: oferta inactiva rechazada al registrar';
  END;
  SELECT count(*) INTO n FROM public.cotizaciones_leads;
  PERFORM pg_temp.assert_true(n=2,'rechazos sin registros parciales');
END
$after$;
