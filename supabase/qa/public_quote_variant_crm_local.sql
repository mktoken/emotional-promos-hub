-- PostgreSQL local desechable. El arnés anterior crea y valida la base vacía.
\set ON_ERROR_STOP on
\ir public_quote_exact_variant_local.sql

-- Recupera únicamente los datos sintéticos del arnés anterior.
UPDATE public.producto_proveedor_ofertas
SET activo=true, color_nombre=NULL
WHERE id IN ('00000000-0000-0000-0000-000000039294','00000000-0000-0000-0000-000000039057');
\ir ../migrations/20261224110000_public_quote_variant_availability_v1.sql

-- Producto general y variante divergentes para comprobar el fallback hacia el CRM.
UPDATE public.productos_publicos
SET datos_generales = datos_generales || '{"material":"Acero","especificaciones_publicas":{"material":"Acero inoxidable"}}'::jsonb
WHERE id='84b25154-2f84-42e8-8cdb-7f90c39480c5';
UPDATE public.producto_proveedor_ofertas SET material='N/A'
WHERE id='00000000-0000-0000-0000-000000039057';


DO $test$
DECLARE
  contact jsonb := '{"name":"Prueba CRM","company":"Empresa QA","email":"crm@example.test","phone":"5598765432"}';
  items jsonb := '[{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":250,"variant_offer_id":"00000000-0000-0000-0000-000000039294","price":999},{"product_id":"84b25154-2f84-42e8-8cdb-7f90c39480c5","quantity":100,"variant_offer_id":"00000000-0000-0000-0000-000000039057"}]';
  r record; replay record; lines jsonb; total numeric; expected text; status_value text;
BEGIN
  PERFORM pg_temp.assert_true(
    (SELECT proacl IS NOT DISTINCT FROM (SELECT proacl FROM old_acl) FROM pg_proc
      WHERE oid='public.submit_public_quote_request(uuid,jsonb,text,jsonb)'::regprocedure),
    'permisos del RPC conservados');
  SELECT * INTO r FROM public.submit_public_quote_request('00000000-0000-0000-0000-000000000201',contact,'individual',items);
  SELECT articulos_cotizados,total_estimado INTO lines,total FROM public.cotizaciones_leads WHERE id=r.quote_id;
  PERFORM pg_temp.assert_true(jsonb_array_length(lines)=2
    AND lines->0->>'sku'='T538-T521' AND lines->1->>'sku'='T538-T521'
    AND lines->0->>'oferta_id'='00000000-0000-0000-0000-000000039294'
    AND lines->1->>'oferta_id'='00000000-0000-0000-0000-000000039057'
    AND lines->0->>'referencia_variante'='39294' AND lines->1->>'referencia_variante'='39057'
    AND lines->0->>'color' IS NULL AND lines->1->>'color' IS NULL,
    'T538-T521 conserva dos ofertas sin nombre de color');
  PERFORM pg_temp.assert_true(lines->0->>'material_variante'='PET'
    AND lines->1->>'material_variante'='N/A'
    AND lines->0->>'material'='Acero'
    AND lines->1->>'material'='Acero'
    AND lines->1#>>'{especificaciones_publicas,material}'='Acero inoxidable',
    'material público de producto disponible para el CRM junto a la variante');
  PERFORM pg_temp.assert_true((lines->0->>'cantidad')::int=250 AND (lines->1->>'cantidad')::int=100
    AND (lines->0->>'precio_unitario_estimado')::numeric=18
    AND (lines->1->>'precio_unitario_estimado')::numeric=20 AND total=6500,
    'cantidades y precio autoritativo sin nuevo límite por cantidad');
  UPDATE public.producto_proveedor_stock SET disponibilidad='agotado',cantidad=0
    WHERE oferta_id='00000000-0000-0000-0000-000000039057';
  SELECT * INTO replay FROM public.submit_public_quote_request('00000000-0000-0000-0000-000000000201',contact,'individual',items);
  PERFORM pg_temp.assert_true(replay.reused AND replay.quote_id=r.quote_id,
    'reintento de solicitud ya registrada conserva idempotencia');
  FOR status_value, expected IN SELECT * FROM (VALUES
    ('agotado','variant_not_available'), ('consultar','variant_availability_unconfirmed'),
    ('disponible','variant_not_available')
  ) AS cases(status_value,expected)
  LOOP
    UPDATE public.producto_proveedor_stock SET disponibilidad=status_value,cantidad=0
      WHERE oferta_id='00000000-0000-0000-0000-000000039057';
    BEGIN
      PERFORM public.submit_public_quote_request('00000000-0000-0000-0000-000000000202',contact,'individual',items);
      RAISE EXCEPTION 'FAIL: se aceptó disponibilidad %', status_value;
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM <> expected THEN RAISE; END IF;
      RAISE NOTICE 'PASS: disponibilidad % rechazada', status_value;
    END;
  END LOOP;
  UPDATE public.producto_proveedor_stock SET disponibilidad='disponible',cantidad=NULL
    WHERE oferta_id='00000000-0000-0000-0000-000000039057';
  BEGIN
    PERFORM public.submit_public_quote_request('00000000-0000-0000-0000-000000000202',contact,'individual',items);
    RAISE EXCEPTION 'FAIL: se aceptó stock sin confirmar';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'variant_availability_unconfirmed' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: cantidad de stock desconocida rechazada';
  END;
  PERFORM pg_temp.assert_true(NOT EXISTS (
    SELECT 1 FROM public.cotizaciones_leads WHERE public_request_id='00000000-0000-0000-0000-000000000202'),
    'rechazo sin solicitud parcial');
END
$test$;

-- Tablas locales mínimas con las columnas usadas por el insert del CRM.
CREATE TABLE public.formal_quotes (id uuid PRIMARY KEY, cotizacion_lead_id uuid NOT NULL);
CREATE TABLE public.formal_quote_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), formal_quote_id uuid NOT NULL REFERENCES public.formal_quotes(id),
  position integer, source text, product_ref_id uuid, clave_producto text, modelo_comercial text, descripcion text, color text,
  imagen_url text, cantidad integer, unidad text, precio_unitario numeric, descuento_pct numeric,
  subtotal numeric, personalizacion jsonb, print_method text, print_colors integer,
  setup_fee numeric, print_unit_price numeric, notes text
);
