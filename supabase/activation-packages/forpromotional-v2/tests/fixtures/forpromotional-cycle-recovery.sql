-- Synthetic schema and data for an isolated PostgreSQL test cluster only.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA cron;
CREATE TABLE cron.job(jobname text, active boolean, command text);
CREATE TABLE public.proveedores(id uuid PRIMARY KEY, code text);
CREATE TABLE public.pricing_rule_sets(id uuid PRIMARY KEY);
CREATE TABLE public.productos_b2b(id uuid PRIMARY KEY);
CREATE TABLE public.provider_raw_products(
  id uuid PRIMARY KEY, proveedor_id uuid, provider_sku text, batch_id uuid, raw_payload jsonb,
  nombre text, descripcion text, categoria text, subcategoria text,
  productos_b2b_id uuid, activo boolean, last_seen_at timestamptz
);
CREATE TABLE public.producto_proveedor_ofertas(
  id uuid PRIMARY KEY, provider_raw_product_id uuid, proveedor_id uuid, variant_sku text,
  color_code text, color_nombre text, modelo text, talla text, material text, imagen_url text,
  atributos jsonb, activo boolean
);
CREATE TABLE public.producto_precio_escalas(
  id uuid PRIMARY KEY, oferta_id uuid, proveedor_id uuid, min_qty integer, max_qty integer,
  unit_cost numeric, currency text, source_field text, updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.producto_proveedor_stock(
  id uuid PRIMARY KEY, oferta_id uuid, proveedor_id uuid, cantidad integer,
  disponibilidad text, updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.producto_b2b_oferta_map(oferta_id uuid, producto_b2b_id uuid, provider_code text);
CREATE TABLE public.catalog_price_cache_v2_generations(
  id uuid PRIMARY KEY, idempotency_key text, mode text, rule_set_id uuid, status text,
  candidate_count integer, processed_count integer, priced_count integer, request_quote_count integer,
  unavailable_count integer, error_count integer, unresolved_count integer,
  started_at timestamptz, completed_at timestamptz, updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.catalog_price_cache_v2_shadow(
  generation_id uuid, product_id uuid, rule_set_id uuid, public_price_status text,
  price_before_tax_mxn numeric, currency text, minimum_quantity integer, calculation_version text,
  computed_at timestamptz, updated_at timestamptz DEFAULT now(), PRIMARY KEY(generation_id, product_id)
);
CREATE TABLE public.catalog_price_v2_releases(
  id uuid PRIMARY KEY, generation_id uuid, is_current boolean, published_at timestamptz,
  published_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  superseded_at timestamptz, superseded_by uuid
);
CREATE TABLE public.pricing_policy_flags(
  policy_key text PRIMARY KEY, enabled boolean NOT NULL, policy_version text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.provider_pricing_rules(
  rule_set_id uuid, provider_code text, cost_factor numeric, notes text,
  updated_at timestamptz DEFAULT now(), PRIMARY KEY(rule_set_id, provider_code)
);
CREATE TABLE public.stock_refresh_locks(scope text, locked_until timestamptz);
CREATE TABLE public.provider_import_batches(proveedor_id uuid, status text);

INSERT INTO public.proveedores VALUES (md5('provider')::uuid, 'forpromotional');
INSERT INTO public.pricing_rule_sets VALUES (md5('rules')::uuid);
INSERT INTO public.productos_b2b VALUES (md5('product')::uuid);
INSERT INTO public.provider_raw_products(id, proveedor_id, provider_sku, activo)
  VALUES (md5('raw')::uuid, md5('provider')::uuid, 'TEST000001', true);
INSERT INTO public.producto_proveedor_ofertas(
  id, provider_raw_product_id, proveedor_id, variant_sku, color_code, color_nombre, modelo, talla, activo)
  VALUES (md5('offer')::uuid, md5('raw')::uuid, md5('provider')::uuid,
    'FP|TEST000001|D000001|MODELO_000001|AZUL|', '', 'AZUL', 'MODELO 000001', '', true);
INSERT INTO public.producto_precio_escalas(
  id, oferta_id, proveedor_id, min_qty, unit_cost, currency, source_field)
  VALUES (md5('scale')::uuid, md5('offer')::uuid, md5('provider')::uuid, 1, 50, 'MXN', 'synthetic');
INSERT INTO public.producto_proveedor_stock(id, oferta_id, proveedor_id, cantidad, disponibilidad)
  VALUES (md5('stock')::uuid, md5('offer')::uuid, md5('provider')::uuid, 10, 'bajo');
INSERT INTO public.producto_b2b_oferta_map
  VALUES (md5('offer')::uuid, md5('product')::uuid, 'forpromotional');
INSERT INTO public.catalog_price_cache_v2_generations(
  id, idempotency_key, mode, rule_set_id, status, candidate_count, processed_count, priced_count,
  request_quote_count, unavailable_count, error_count, unresolved_count, completed_at)
  VALUES (md5('base')::uuid, 'synthetic-base', 'shadow_write', md5('rules')::uuid,
    'certified', 1, 1, 1, 0, 0, 0, 0, now());
INSERT INTO public.catalog_price_cache_v2_shadow(
  generation_id, product_id, rule_set_id, public_price_status, price_before_tax_mxn,
  currency, minimum_quantity, calculation_version, computed_at)
  VALUES (md5('base')::uuid, md5('product')::uuid, md5('rules')::uuid,
    'priced', 100, 'MXN', 1, 'synthetic', now());
INSERT INTO public.catalog_price_v2_releases(id, generation_id, is_current, published_at, published_by)
  VALUES (md5('release')::uuid, md5('base')::uuid, true, now(), md5('publisher')::uuid);
INSERT INTO public.provider_pricing_rules VALUES (md5('rules')::uuid, 'forpromotional', 1.03, 'synthetic', now());
INSERT INTO public.pricing_policy_flags(policy_key, enabled, policy_version)
  VALUES ('forpromotional_continuous_v1', false, 'forpromotional-continuous-v1');
