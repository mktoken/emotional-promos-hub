-- Synthetic end-to-end staging, completion, certification and activation.
-- candidate_id and claim_id are substituted by the local PostgreSQL harness.
CREATE TEMP TABLE fixture AS
SELECT 'FP|TEST000001|D000001|MODELO_000001|AZUL|'::text AS variant_key,
  jsonb_build_object('id_articulo','TEST000001','id_artd','D000001',
    'modelo','MODELO 000001','color','AZUL','talla','','precio',400,'precio_desc',57.38,
    'opc_promo','N','opc_unico','N','inventario',10,'categoria','SINTETICO') AS raw,
  NULL::text AS variant_hash, NULL::text AS fingerprint;
UPDATE fixture SET variant_hash = public.pe_forpromotional_variant_hash_v3(variant_key, jsonb_build_array(raw));
UPDATE fixture SET fingerprint = public.pe_forpromotional_sha256_v3('forpromotional-snapshot-v3:' || variant_hash);
SELECT public.pe_forpromotional_capture_source_v1(:'candidate_id'::uuid, :'claim_id'::uuid,
  fingerprint, jsonb_build_array(raw), jsonb_build_array(jsonb_build_object(
    'variant_key',variant_key,'variant_hash',variant_hash,'api_occurrences',1))) FROM fixture;
INSERT INTO public.forpromotional_atomic_variant_shadow(
  candidate_id, variant_key, provider_sku, variant_sku, api_occurrences,
  unit_cost, stock_qty, stock_status, commercial_mode, source_field, publication_state,
  offer_id, scale_id, stock_id, product_id, control_data, api_seen_at, fingerprint_version, source_fingerprint
)
SELECT :'candidate_id'::uuid, variant_key, 'TEST000001', variant_key, 1,
  57.38, 10, 'bajo', 'normal', 'forpromotional.api.precio_desc', 'publishable',
  md5('offer')::uuid, md5('scale')::uuid, md5('stock')::uuid, md5('product')::uuid,
  jsonb_build_object('variant_evidence', jsonb_build_object('schema_version', 1,
    'source', 'forpromotional.api.products', 'variant_key', variant_key,
    'raw_records', jsonb_build_array(raw))), now(), 3, fingerprint FROM fixture;
INSERT INTO public.forpromotional_atomic_cost_shadow(
  candidate_id, offer_id, scale_id, stock_id, product_id, provider_sku, variant_sku,
  unit_cost, currency, source_field, supplier_moq, stock_qty, stock_status, commercial_mode,
  api_seen_at, fingerprint_version, source_fingerprint
)
SELECT :'candidate_id'::uuid, md5('offer')::uuid, md5('scale')::uuid, md5('stock')::uuid,
  md5('product')::uuid, 'TEST000001', variant_key, 57.38, 'MXN',
  'forpromotional.api.precio_desc', 1, 10, 'bajo', 'normal', now(), 3, fingerprint FROM fixture;
SELECT public.pe_forpromotional_complete_source_v1(:'candidate_id'::uuid, fingerprint) FROM fixture;
SELECT public.pe_forpromotional_complete_source_v1(:'candidate_id'::uuid, fingerprint) FROM fixture;
SELECT public.pe_forpromotional_capture_source_v1(:'candidate_id'::uuid, :'claim_id'::uuid,
  fingerprint, jsonb_build_array(raw), jsonb_build_array(jsonb_build_object(
    'variant_key',variant_key,'variant_hash',variant_hash,'api_occurrences',1))) FROM fixture;
SELECT public.pe_forpromotional_cycle_certify_v1(:'candidate_id'::uuid);
SELECT public.pe_forpromotional_cycle_activate_v1(:'candidate_id'::uuid);
