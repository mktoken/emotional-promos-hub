-- Proposed contract for ForPromotional V2 certification.
-- Apply only after 10, 10a and 16, before deploying the v3 writers.
-- Existing candidates cannot be upgraded. Start a new candidate after installation.
BEGIN;

SET LOCAL search_path = pg_catalog, public, pg_temp;

-- Refuse to overwrite objects that cannot be restored from this installation.
DO $preflight$
BEGIN
  IF to_regclass('public.forpromotional_certification_v3_installation') IS NOT NULL
     OR to_regclass('public.forpromotional_atomic_snapshot_variants') IS NOT NULL
     OR to_regclass('public.forpromotional_certification_v3_rollback_archive') IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = ANY(ARRAY['pe_forpromotional_sha256_v3', 'pe_forpromotional_canonical_json_v3', 'pe_forpromotional_variant_hash_v3', 'pe_forpromotional_identity_part_v3', 'pe_forpromotional_variant_key_v3', 'pe_forpromotional_number_v3', 'pe_forpromotional_js_trim_v3', 'pe_forpromotional_api_number_v3', 'pe_forpromotional_enabled_flag_v3', 'pe_forpromotional_resolve_api_cost_v3', 'pe_forpromotional_assert_manifest_v3', 'pe_forpromotional_assert_variant_v3', 'pe_forpromotional_assert_cost_v3', 'pe_forpromotional_assert_candidate_v3', 'pe_forpromotional_guard_candidate_v3', 'pe_forpromotional_guard_row_v3', 'pe_forpromotional_bind_snapshot_v3', 'pe_forpromotional_complete_snapshot_v3']::text[])
     ) OR EXISTS (
       SELECT 1 FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgname = ANY(ARRAY['pe_forpromotional_candidate_guard_v3', 'pe_forpromotional_variant_guard_v3', 'pe_forpromotional_cost_guard_v3', 'pe_forpromotional_exception_guard_v3']::text[])
     ) OR EXISTS (
       SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND NOT a.attisdropped AND
         ((c.relname = 'forpromotional_atomic_candidates' AND a.attname IN
           ('api_fingerprint_version','api_expected_source_fingerprint'))
          OR (c.relname IN ('forpromotional_atomic_variant_shadow',
             'forpromotional_atomic_cost_shadow','forpromotional_atomic_exceptions')
             AND a.attname IN ('fingerprint_version','source_fingerprint')))
     ) THEN
    RAISE EXCEPTION 'V3 objects already exist or lack a verified installation record';
  END IF;
END
$preflight$;

CREATE TABLE public.forpromotional_certification_v3_installation (
  installation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract text NOT NULL UNIQUE CHECK (contract = 'forpromotional-certification-v3-r1'),
  installed_at timestamptz NOT NULL DEFAULT now(),
  rolled_back_at timestamptz,
  function_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  trigger_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  manifest_schema_hash text
);
ALTER TABLE public.forpromotional_certification_v3_installation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.forpromotional_certification_v3_installation
  FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO public.forpromotional_certification_v3_installation (contract)
VALUES ('forpromotional-certification-v3-r1');


ALTER TABLE public.forpromotional_atomic_candidates
  ADD COLUMN IF NOT EXISTS api_fingerprint_version integer,
  ADD COLUMN IF NOT EXISTS api_expected_source_fingerprint text;
-- Setting the default separately leaves existing candidates unversioned.
ALTER TABLE public.forpromotional_atomic_candidates
  ALTER COLUMN api_fingerprint_version SET DEFAULT 3;

ALTER TABLE public.forpromotional_atomic_variant_shadow
  ADD COLUMN IF NOT EXISTS fingerprint_version integer,
  ADD COLUMN IF NOT EXISTS source_fingerprint text;
ALTER TABLE public.forpromotional_atomic_cost_shadow
  ADD COLUMN IF NOT EXISTS fingerprint_version integer,
  ADD COLUMN IF NOT EXISTS source_fingerprint text;
ALTER TABLE public.forpromotional_atomic_exceptions
  ADD COLUMN IF NOT EXISTS fingerprint_version integer,
  ADD COLUMN IF NOT EXISTS source_fingerprint text;

-- The first page commits to every variant. Writers cannot change this manifest.
CREATE TABLE IF NOT EXISTS public.forpromotional_atomic_snapshot_variants (
  candidate_id uuid NOT NULL REFERENCES public.forpromotional_atomic_candidates(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  variant_key text NOT NULL,
  variant_hash text NOT NULL CHECK (variant_hash ~ '^[0-9a-f]{64}$'),
  api_occurrences integer NOT NULL CHECK (api_occurrences > 0),
  fingerprint_version integer NOT NULL CHECK (fingerprint_version = 3),
  source_fingerprint text NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (candidate_id, variant_key)
);
ALTER TABLE public.forpromotional_atomic_snapshot_variants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.forpromotional_atomic_snapshot_variants
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_sha256_v3(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT encode(sha256(convert_to(p_text, 'UTF8')), 'hex')
$fn$;

-- Matches canonicalForPromotionalJson. Numbers are written without exponents.
CREATE OR REPLACE FUNCTION public.pe_forpromotional_canonical_json_v3(p_value jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_result text;
BEGIN
  CASE jsonb_typeof(p_value)
    WHEN 'object' THEN
      SELECT '{' || COALESCE(string_agg(
        to_jsonb(e.key)::text || ':' || public.pe_forpromotional_canonical_json_v3(e.value),
        ',' ORDER BY e.key COLLATE "C"), '') || '}'
      INTO v_result FROM jsonb_each(p_value) AS e;
    WHEN 'array' THEN
      SELECT '[' || COALESCE(string_agg(
        public.pe_forpromotional_canonical_json_v3(e.value), ',' ORDER BY e.ordinality), '') || ']'
      INTO v_result FROM jsonb_array_elements(p_value) WITH ORDINALITY AS e(value, ordinality);
    WHEN 'number' THEN
      v_result := trim_scale((p_value #>> '{}')::numeric)::text;
    ELSE
      v_result := p_value::text;
  END CASE;
  RETURN v_result;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_variant_hash_v3(p_key text, p_records jsonb)
RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT public.pe_forpromotional_sha256_v3(
    'forpromotional-variant-v3:' || to_jsonb(p_key)::text || ':' ||
    COALESCE(string_agg(h.hash, '' ORDER BY h.hash COLLATE "C"), '')
  )
  FROM (
    SELECT public.pe_forpromotional_sha256_v3(
      public.pe_forpromotional_canonical_json_v3(e.value)
    ) AS hash
    FROM jsonb_array_elements(p_records) AS e(value)
  ) AS h
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_identity_part_v3(p_value jsonb, p_mode text)
RETURNS text LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_text text;
BEGIN
  IF p_value IS NULL OR p_value = 'null'::jsonb THEN RETURN ''; END IF;
  IF jsonb_typeof(p_value) NOT IN ('string', 'number') THEN
    RAISE EXCEPTION 'invalid variant identity';
  END IF;
  v_text := p_value #>> '{}';
  IF position('|' IN v_text) > 0 THEN RAISE EXCEPTION 'invalid variant identity'; END IF;
  v_text := upper(regexp_replace(v_text, '^[[:space:]]+|[[:space:]]+$', '', 'g'));
  IF p_mode = 'key' THEN
    RETURN regexp_replace(v_text, '[[:space:]]+', '_', 'g');
  ELSIF p_mode = 'display' THEN
    RETURN regexp_replace(v_text, '[[:space:]]+', ' ', 'g');
  END IF;
  RETURN v_text;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_variant_key_v3(p_record jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
  IF jsonb_typeof(p_record) <> 'object'
     OR public.pe_forpromotional_identity_part_v3(p_record->'id_articulo', 'trim') = '' THEN
    RAISE EXCEPTION 'missing variant identity';
  END IF;
  RETURN 'FP|' ||
    public.pe_forpromotional_identity_part_v3(p_record->'id_articulo', 'key') || '|' ||
    public.pe_forpromotional_identity_part_v3(p_record->'id_artd', 'key') || '|' ||
    public.pe_forpromotional_identity_part_v3(p_record->'modelo', 'key') || '|' ||
    public.pe_forpromotional_identity_part_v3(p_record->'color', 'key') || '|' ||
    public.pe_forpromotional_identity_part_v3(p_record->'talla', 'key');
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_number_v3(p_value jsonb)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_text text;
BEGIN
  IF jsonb_typeof(p_value) NOT IN ('number', 'string') THEN RETURN NULL; END IF;
  v_text := regexp_replace(p_value #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g');
  IF v_text !~ '^[+-]?[0-9]+(\.[0-9]+)?$' THEN RETURN NULL; END IF;
  RETURN v_text::numeric;
END
$fn$;

-- Mirror the existing TypeScript API cost resolver for certification.
-- Raw cost evidence is additionally subject to the stricter snapshot number contract.
CREATE OR REPLACE FUNCTION public.pe_forpromotional_js_trim_v3(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT btrim(p_text, chr(9)||chr(10)||chr(11)||chr(12)||chr(13)||chr(32)||chr(160)||
    chr(5760)||chr(8192)||chr(8193)||chr(8194)||chr(8195)||chr(8196)||chr(8197)||
    chr(8198)||chr(8199)||chr(8200)||chr(8201)||chr(8202)||chr(8232)||chr(8233)||
    chr(8239)||chr(8287)||chr(12288)||chr(65279))
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_api_number_v3(p_value jsonb)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_text text; v_number numeric;
BEGIN
  IF jsonb_typeof(p_value) = 'number' THEN
    v_number := (p_value #>> '{}')::numeric;
  ELSIF jsonb_typeof(p_value) = 'string' THEN
    v_text := regexp_replace(p_value #>> '{}', '[^0-9.-]', '', 'g');
    IF v_text !~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' THEN RETURN NULL; END IF;
    v_number := v_text::numeric;
  ELSE
    RETURN NULL;
  END IF;
  -- JavaScript rejects nonfinite numbers.
  PERFORM v_number::double precision;
  RETURN v_number;
EXCEPTION WHEN numeric_value_out_of_range OR invalid_text_representation THEN
  RETURN NULL;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_enabled_flag_v3(p_value jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_item jsonb; v_enabled boolean := false;
BEGIN
  CASE jsonb_typeof(p_value)
    WHEN 'string' THEN
      -- String(value).trim().toUpperCase() === 'S', including long s.
      RETURN public.pe_forpromotional_js_trim_v3(p_value #>> '{}') IN ('S','s',chr(383));
    WHEN 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(p_value) LOOP
        v_enabled := public.pe_forpromotional_enabled_flag_v3(v_item);
      END LOOP;
      RETURN jsonb_array_length(p_value) = 1 AND v_enabled;
    WHEN 'object' THEN
      IF p_value ? 'toString' THEN RAISE EXCEPTION 'invalid commercial flag'; END IF;
      RETURN false;
    ELSE RETURN false;
  END CASE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_resolve_api_cost_v3(p_record jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_list numeric; v_cost numeric; v_promo boolean; v_unique boolean; v_reason text;
BEGIN
  IF jsonb_typeof(p_record) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid commercial record';
  END IF;
  v_list := public.pe_forpromotional_api_number_v3(p_record->'precio');
  v_cost := public.pe_forpromotional_api_number_v3(p_record->'precio_desc');
  v_promo := public.pe_forpromotional_enabled_flag_v3(p_record->'opc_promo');
  v_unique := public.pe_forpromotional_enabled_flag_v3(p_record->'opc_unico');
  IF v_promo AND v_unique THEN
    v_reason := 'conflicting_commercial_flags';
  ELSIF v_cost IS NULL OR v_cost <= 0 THEN
    v_reason := 'missing_or_invalid_precio_desc';
  ELSIF (v_promo OR v_unique) AND v_list IS NOT NULL AND v_list > 0 AND v_cost > v_list THEN
    v_reason := 'precio_desc_above_precio';
  END IF;
  IF v_reason IS NOT NULL THEN
    RETURN jsonb_build_object('unit_cost', 0, 'source', 'forpromotional.api.precio_desc',
      'commercial_mode', 'review', 'manual_review', true, 'review_reason', v_reason);
  END IF;
  RETURN jsonb_build_object('unit_cost', v_cost, 'source', 'forpromotional.api.precio_desc',
    'commercial_mode', CASE WHEN v_unique THEN 'unique' WHEN v_promo THEN 'promotion' ELSE 'normal' END,
    'manual_review', false);
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_assert_manifest_v3(
  p_candidate_id uuid, p_version integer, p_fingerprint text,
  p_records integer, p_unique integer, p_duplicates integer
)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_count bigint; v_records bigint; v_hash text; v_bad bigint;
BEGIN
  IF p_version IS DISTINCT FROM 3 OR p_fingerprint IS NULL
     OR p_fingerprint !~ '^[0-9a-f]{64}$' OR p_records IS NULL OR p_unique IS NULL
     OR p_duplicates IS NULL OR p_unique <= 0 OR p_duplicates < 0
     OR p_records::bigint <> p_unique::bigint + p_duplicates::bigint THEN
    RAISE EXCEPTION 'invalid snapshot metadata';
  END IF;
  SELECT count(*), COALESCE(sum(m.api_occurrences), 0),
         public.pe_forpromotional_sha256_v3(
           'forpromotional-snapshot-v3:' ||
           COALESCE(string_agg(m.variant_hash, '' ORDER BY m.variant_hash COLLATE "C"), '')
         ),
         count(*) FILTER (WHERE m.fingerprint_version IS DISTINCT FROM p_version
                              OR m.source_fingerprint IS DISTINCT FROM p_fingerprint)
  INTO v_count, v_records, v_hash, v_bad
  FROM public.forpromotional_atomic_snapshot_variants AS m
  WHERE m.candidate_id = p_candidate_id;
  IF v_count <> p_unique OR v_records <> p_records OR v_bad <> 0
     OR v_hash IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION 'snapshot manifest does not match fingerprint or counts';
  END IF;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_assert_variant_v3(
  p_variant public.forpromotional_atomic_variant_shadow,
  p_candidate public.forpromotional_atomic_candidates
)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_manifest public.forpromotional_atomic_snapshot_variants%ROWTYPE;
  v_proof jsonb; v_records jsonb; v_raw jsonb; v_identity jsonb; v_first_identity jsonb;
  v_first jsonb; v_cost numeric; v_stock numeric; v_offer record; v_bucket text; v_resolution jsonb;
BEGIN
  IF p_variant.candidate_id IS DISTINCT FROM p_candidate.id
     OR p_variant.fingerprint_version IS DISTINCT FROM 3
     OR p_variant.source_fingerprint IS DISTINCT FROM p_candidate.api_expected_source_fingerprint
     OR p_variant.source_fingerprint IS NULL
     OR p_variant.variant_sku IS DISTINCT FROM p_variant.variant_key THEN
    RAISE EXCEPTION 'variant snapshot binding mismatch';
  END IF;
  SELECT * INTO v_manifest FROM public.forpromotional_atomic_snapshot_variants
  WHERE candidate_id = p_candidate.id AND variant_key = p_variant.variant_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'variant is not in snapshot manifest'; END IF;
  v_proof := p_variant.control_data->'variant_evidence';
  v_records := v_proof->'raw_records';
  IF jsonb_typeof(v_proof) IS DISTINCT FROM 'object'
     OR v_proof->'schema_version' IS DISTINCT FROM '1'::jsonb
     OR v_proof->>'source' IS DISTINCT FROM 'forpromotional.api.products'
     OR v_proof->>'variant_key' IS DISTINCT FROM p_variant.variant_key
     OR jsonb_typeof(v_records) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'raw variant evidence is missing';
  END IF;
  IF jsonb_array_length(v_records) = 0
     OR jsonb_array_length(v_records) IS DISTINCT FROM p_variant.api_occurrences
     OR p_variant.api_occurrences IS DISTINCT FROM v_manifest.api_occurrences
     OR public.pe_forpromotional_variant_hash_v3(p_variant.variant_key, v_records)
        IS DISTINCT FROM v_manifest.variant_hash THEN
    RAISE EXCEPTION 'raw variant evidence does not match snapshot manifest';
  END IF;
  IF p_variant.unit_cost IS NULL OR p_variant.unit_cost <= 0
     OR p_variant.stock_qty IS NULL OR p_variant.stock_qty < 0
     OR p_variant.source_field IS DISTINCT FROM 'forpromotional.api.precio_desc'
     OR p_variant.commercial_mode IS NULL
     OR p_variant.commercial_mode NOT IN ('normal','promotion','unique') THEN
    RAISE EXCEPTION 'variant cost or stock is incomplete';
  END IF;
  v_bucket := CASE WHEN p_variant.stock_qty >= 50 THEN 'disponible'
                   WHEN p_variant.stock_qty >= 1 THEN 'bajo' ELSE 'agotado' END;
  IF p_variant.stock_status IS DISTINCT FROM v_bucket THEN
    RAISE EXCEPTION 'variant stock status mismatch';
  END IF;
  FOR v_raw IN SELECT value FROM jsonb_array_elements(v_records) LOOP
    IF public.pe_forpromotional_variant_key_v3(v_raw) IS DISTINCT FROM p_variant.variant_key
       OR public.pe_forpromotional_identity_part_v3(v_raw->'id_articulo', 'trim')
          IS DISTINCT FROM p_variant.provider_sku THEN
      RAISE EXCEPTION 'raw variant identity mismatch';
    END IF;
    v_identity := jsonb_build_array(
      public.pe_forpromotional_identity_part_v3(v_raw->'id_articulo', 'display'),
      public.pe_forpromotional_identity_part_v3(v_raw->'id_artd', 'display'),
      public.pe_forpromotional_identity_part_v3(v_raw->'modelo', 'display'),
      public.pe_forpromotional_identity_part_v3(v_raw->'color', 'display'),
      public.pe_forpromotional_identity_part_v3(v_raw->'talla', 'display')
    );
    IF v_first_identity IS NULL THEN v_first_identity := v_identity; v_first := v_raw;
    ELSIF v_first_identity IS DISTINCT FROM v_identity THEN
      RAISE EXCEPTION 'conflicting raw variant identities';
    END IF;
    v_cost := public.pe_forpromotional_number_v3(v_raw->'precio_desc');
    v_stock := public.pe_forpromotional_number_v3(v_raw->'inventario');
    v_resolution := public.pe_forpromotional_resolve_api_cost_v3(v_raw);
    IF v_resolution->'manual_review' IS DISTINCT FROM 'false'::jsonb
       OR (v_resolution->>'unit_cost')::numeric IS DISTINCT FROM p_variant.unit_cost
       OR v_resolution->>'commercial_mode' IS DISTINCT FROM p_variant.commercial_mode
       OR v_resolution->>'source' IS DISTINCT FROM p_variant.source_field THEN
      RAISE EXCEPTION 'raw variant violates commercial cost rules';
    END IF;
    IF v_cost IS NULL OR v_cost IS DISTINCT FROM p_variant.unit_cost
       OR v_stock IS NULL OR v_stock < 0
       OR floor(v_stock) IS DISTINCT FROM p_variant.stock_qty::numeric THEN
      RAISE EXCEPTION 'raw variant cost or stock mismatch';
    END IF;
  END LOOP;

  IF p_variant.publication_state = 'publishable' THEN
    SELECT o.variant_sku, o.color_nombre, o.modelo, o.talla, r.provider_sku
    INTO v_offer
    FROM public.producto_proveedor_ofertas AS o
    JOIN public.provider_raw_products AS r ON r.id = o.provider_raw_product_id
    WHERE o.id = p_variant.offer_id AND o.proveedor_id = p_candidate.provider_id
      AND r.proveedor_id = p_candidate.provider_id AND o.activo = true;
    IF NOT FOUND OR v_offer.variant_sku IS DISTINCT FROM p_variant.variant_sku
       OR public.pe_forpromotional_identity_part_v3(to_jsonb(v_offer.provider_sku), 'trim')
          IS DISTINCT FROM p_variant.provider_sku
       OR public.pe_forpromotional_identity_part_v3(to_jsonb(v_offer.color_nombre), 'display')
          IS DISTINCT FROM public.pe_forpromotional_identity_part_v3(v_first->'color', 'display')
       OR public.pe_forpromotional_identity_part_v3(to_jsonb(v_offer.modelo), 'display')
          IS DISTINCT FROM public.pe_forpromotional_identity_part_v3(v_first->'modelo', 'display')
       OR public.pe_forpromotional_identity_part_v3(to_jsonb(v_offer.talla), 'key')
          IS DISTINCT FROM public.pe_forpromotional_identity_part_v3(v_first->'talla', 'key') THEN
      RAISE EXCEPTION 'published offer does not match raw variant identity';
    END IF;
  END IF;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_assert_cost_v3(
  p_cost public.forpromotional_atomic_cost_shadow,
  p_candidate public.forpromotional_atomic_candidates
)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_variant public.forpromotional_atomic_variant_shadow%ROWTYPE;
BEGIN
  IF p_cost.candidate_id IS DISTINCT FROM p_candidate.id
     OR p_cost.fingerprint_version IS DISTINCT FROM 3
     OR p_cost.source_fingerprint IS NULL
     OR p_cost.source_fingerprint IS DISTINCT FROM p_candidate.api_expected_source_fingerprint THEN
    RAISE EXCEPTION 'cost snapshot binding mismatch';
  END IF;
  SELECT * INTO v_variant FROM public.forpromotional_atomic_variant_shadow
  WHERE candidate_id = p_candidate.id AND variant_key = p_cost.variant_sku;
  IF NOT FOUND OR v_variant.publication_state IS DISTINCT FROM 'publishable'
     OR ROW(v_variant.provider_sku, v_variant.variant_sku, v_variant.offer_id,
            v_variant.scale_id, v_variant.stock_id, v_variant.product_id,
            v_variant.unit_cost, v_variant.stock_qty, v_variant.stock_status,
            v_variant.source_field, v_variant.commercial_mode, v_variant.fingerprint_version,
            v_variant.source_fingerprint)
        IS DISTINCT FROM
        ROW(p_cost.provider_sku, p_cost.variant_sku, p_cost.offer_id,
            p_cost.scale_id, p_cost.stock_id, p_cost.product_id,
            p_cost.unit_cost, p_cost.stock_qty, p_cost.stock_status,
            p_cost.source_field, p_cost.commercial_mode, p_cost.fingerprint_version,
            p_cost.source_fingerprint) THEN
    RAISE EXCEPTION 'prepared cost does not match variant evidence';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto_precio_escalas AS s
    JOIN public.producto_proveedor_stock AS st ON st.oferta_id = s.oferta_id
      AND st.proveedor_id = s.proveedor_id
    WHERE s.id = p_cost.scale_id AND s.oferta_id = p_cost.offer_id
      AND s.proveedor_id = p_candidate.provider_id AND s.min_qty = p_cost.supplier_moq
      AND st.id = p_cost.stock_id
  ) THEN
    RAISE EXCEPTION 'prepared cost references do not match offer';
  END IF;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_assert_candidate_v3(p_candidate_id uuid)
RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_candidate public.forpromotional_atomic_candidates%ROWTYPE;
        v_count bigint; v_records bigint; v_variant public.forpromotional_atomic_variant_shadow%ROWTYPE;
        v_cost public.forpromotional_atomic_cost_shadow%ROWTYPE;
BEGIN
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates WHERE id = p_candidate_id;
  IF NOT FOUND OR v_candidate.api_fingerprint_version IS DISTINCT FROM 3
     OR v_candidate.api_expected_source_fingerprint IS NULL
     OR v_candidate.api_source_fingerprint IS DISTINCT FROM v_candidate.api_expected_source_fingerprint THEN
    RAISE EXCEPTION 'candidate has no current snapshot binding';
  END IF;
  PERFORM public.pe_forpromotional_assert_manifest_v3(
    p_candidate_id, v_candidate.api_fingerprint_version, v_candidate.api_expected_source_fingerprint,
    v_candidate.api_record_count, v_candidate.api_unique_variant_count, v_candidate.api_duplicate_record_count
  );
  SELECT count(*), COALESCE(sum(api_occurrences), 0) INTO v_count, v_records
  FROM public.forpromotional_atomic_variant_shadow WHERE candidate_id = p_candidate_id;
  IF v_count IS DISTINCT FROM v_candidate.api_unique_variant_count::bigint
     OR v_records IS DISTINCT FROM v_candidate.api_record_count::bigint THEN
    RAISE EXCEPTION 'candidate variant inventory is incomplete';
  END IF;
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_exceptions WHERE candidate_id = p_candidate_id) THEN
    RAISE EXCEPTION 'candidate contains unresolved exceptions';
  END IF;
  FOR v_variant IN SELECT * FROM public.forpromotional_atomic_variant_shadow
                   WHERE candidate_id = p_candidate_id LOOP
    PERFORM public.pe_forpromotional_assert_variant_v3(v_variant, v_candidate);
    IF v_variant.publication_state = 'publishable' AND NOT EXISTS (
      SELECT 1 FROM public.forpromotional_atomic_cost_shadow
      WHERE candidate_id = p_candidate_id AND variant_sku = v_variant.variant_key
        AND offer_id = v_variant.offer_id
    ) THEN
      RAISE EXCEPTION 'publishable variant has no prepared cost';
    END IF;
  END LOOP;
  FOR v_cost IN SELECT * FROM public.forpromotional_atomic_cost_shadow
                WHERE candidate_id = p_candidate_id LOOP
    PERFORM public.pe_forpromotional_assert_cost_v3(v_cost, v_candidate);
  END LOOP;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_guard_candidate_v3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.api_fingerprint_version IS DISTINCT FROM 3
       OR NEW.api_expected_source_fingerprint IS NOT NULL OR NEW.api_source_fingerprint IS NOT NULL
       OR NEW.api_record_count IS NOT NULL OR NEW.api_unique_variant_count IS NOT NULL
       OR NEW.api_duplicate_record_count IS NOT NULL OR NEW.api_complete
       OR NEW.status IN ('certified','active') THEN
      RAISE EXCEPTION 'new candidate must start without a snapshot';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.api_fingerprint_version IS DISTINCT FROM OLD.api_fingerprint_version THEN
    RAISE EXCEPTION 'candidate fingerprint version is immutable';
  END IF;
  IF OLD.api_expected_source_fingerprint IS NOT NULL THEN
    IF ROW(NEW.api_expected_source_fingerprint, NEW.api_source_fingerprint, NEW.api_record_count,
           NEW.api_unique_variant_count, NEW.api_duplicate_record_count)
       IS DISTINCT FROM
       ROW(OLD.api_expected_source_fingerprint, OLD.api_source_fingerprint, OLD.api_record_count,
           OLD.api_unique_variant_count, OLD.api_duplicate_record_count) THEN
      RAISE EXCEPTION 'candidate snapshot binding is immutable';
    END IF;
  ELSIF NEW.api_expected_source_fingerprint IS NOT NULL THEN
    IF OLD.api_fingerprint_version IS DISTINCT FROM 3 OR OLD.status <> 'building' OR OLD.api_complete
       OR OLD.api_source_fingerprint IS NOT NULL OR OLD.api_record_count IS NOT NULL
       OR OLD.api_unique_variant_count IS NOT NULL OR OLD.api_duplicate_record_count IS NOT NULL
       OR NEW.api_source_fingerprint IS DISTINCT FROM NEW.api_expected_source_fingerprint THEN
      RAISE EXCEPTION 'legacy or incomplete candidate cannot bind a snapshot';
    END IF;
    PERFORM public.pe_forpromotional_assert_manifest_v3(
      NEW.id, NEW.api_fingerprint_version, NEW.api_expected_source_fingerprint,
      NEW.api_record_count, NEW.api_unique_variant_count, NEW.api_duplicate_record_count
    );
  ELSIF OLD.api_fingerprint_version = 3 AND
        ROW(NEW.api_source_fingerprint, NEW.api_record_count, NEW.api_unique_variant_count,
            NEW.api_duplicate_record_count)
        IS DISTINCT FROM
        ROW(OLD.api_source_fingerprint, OLD.api_record_count, OLD.api_unique_variant_count,
            OLD.api_duplicate_record_count) THEN
    RAISE EXCEPTION 'candidate metrics require a bound snapshot';
  END IF;
  IF OLD.api_complete AND (NOT NEW.api_complete
     OR NEW.api_completed_at IS DISTINCT FROM OLD.api_completed_at) THEN
    RAISE EXCEPTION 'completed snapshot is immutable';
  END IF;
  IF NEW.api_complete AND NOT OLD.api_complete THEN
    PERFORM public.pe_forpromotional_assert_candidate_v3(OLD.id);
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('certified','active') THEN
    IF NOT OLD.api_complete OR (NEW.status = 'certified' AND OLD.status <> 'building')
       OR (NEW.status = 'active' AND OLD.status <> 'certified') THEN
      RAISE EXCEPTION 'candidate must be complete and certified before activation';
    END IF;
    PERFORM public.pe_forpromotional_assert_candidate_v3(OLD.id);
  END IF;
  RETURN NEW;
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_guard_row_v3()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_candidate public.forpromotional_atomic_candidates%ROWTYPE;
  v_old jsonb; v_new jsonb; v_existing jsonb; v_key text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates
    WHERE id = OLD.candidate_id FOR UPDATE;
    IF v_candidate.api_expected_source_fingerprint IS NOT NULL THEN
      RAISE EXCEPTION 'bound snapshot rows cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.candidate_id IS DISTINCT FROM OLD.candidate_id THEN
    RAISE EXCEPTION 'snapshot row cannot change candidate';
  END IF;
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates
  WHERE id = NEW.candidate_id FOR UPDATE;
  IF NOT FOUND OR v_candidate.api_fingerprint_version IS DISTINCT FROM 3
     OR v_candidate.api_expected_source_fingerprint IS NULL
     OR NEW.fingerprint_version IS DISTINCT FROM 3
     OR NEW.source_fingerprint IS DISTINCT FROM v_candidate.api_expected_source_fingerprint THEN
    RAISE EXCEPTION 'snapshot row has no matching candidate binding';
  END IF;
  IF v_candidate.status <> 'building' OR v_candidate.api_complete THEN
    IF TG_OP <> 'INSERT' OR NOT (v_candidate.api_complete
       AND v_candidate.status IN ('building','certified','active','superseded')) THEN
      RAISE EXCEPTION 'completed snapshot rows are immutable';
    END IF;
    -- A concurrent retry may arrive after completion. Only an identical row is a no-op.
    IF TG_TABLE_NAME = 'forpromotional_atomic_variant_shadow' THEN
      SELECT to_jsonb(t) INTO v_existing FROM public.forpromotional_atomic_variant_shadow AS t
      WHERE t.candidate_id = NEW.candidate_id AND t.variant_key = NEW.variant_key;
    ELSIF TG_TABLE_NAME = 'forpromotional_atomic_cost_shadow' THEN
      SELECT to_jsonb(t) INTO v_existing FROM public.forpromotional_atomic_cost_shadow AS t
      WHERE t.candidate_id = NEW.candidate_id AND t.offer_id = NEW.offer_id;
    ELSE
      SELECT to_jsonb(t) INTO v_existing FROM public.forpromotional_atomic_exceptions AS t
      WHERE t.candidate_id = NEW.candidate_id AND t.provider_sku = NEW.provider_sku
        AND t.variant_key = NEW.variant_key AND t.reason = NEW.reason;
    END IF;
    IF v_existing IS NULL THEN RAISE EXCEPTION 'completed snapshot cannot accept new rows'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'forpromotional_atomic_variant_shadow' THEN
    PERFORM public.pe_forpromotional_assert_variant_v3(NEW, v_candidate);
  ELSIF TG_TABLE_NAME = 'forpromotional_atomic_cost_shadow' THEN
    PERFORM public.pe_forpromotional_assert_cost_v3(NEW, v_candidate);
  ELSE
    v_key := NEW.variant_key;
    IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_snapshot_variants
                   WHERE candidate_id = NEW.candidate_id AND variant_key = v_key) THEN
      RAISE EXCEPTION 'exception is not in snapshot manifest';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' OR v_existing IS NOT NULL THEN
    IF TG_OP = 'UPDATE' THEN v_old := to_jsonb(OLD); ELSE v_old := v_existing; END IF;
    v_old := v_old - ARRAY['id','created_at','updated_at','api_seen_at'];
    v_new := to_jsonb(NEW) - ARRAY['id','created_at','updated_at','api_seen_at'];
    IF TG_TABLE_NAME = 'forpromotional_atomic_variant_shadow' THEN
      -- The manifest already checks the raw record multiset, independent of order.
      v_old := v_old #- '{control_data,variant_evidence,raw_records}';
      v_new := v_new #- '{control_data,variant_evidence,raw_records}';
    END IF;
    IF v_old IS DISTINCT FROM v_new THEN
      RAISE EXCEPTION 'snapshot retry differs from the stored row';
    END IF;
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS pe_forpromotional_candidate_guard_v3 ON public.forpromotional_atomic_candidates;
CREATE TRIGGER pe_forpromotional_candidate_guard_v3
BEFORE INSERT OR UPDATE ON public.forpromotional_atomic_candidates
FOR EACH ROW EXECUTE FUNCTION public.pe_forpromotional_guard_candidate_v3();
DROP TRIGGER IF EXISTS pe_forpromotional_variant_guard_v3 ON public.forpromotional_atomic_variant_shadow;
CREATE TRIGGER pe_forpromotional_variant_guard_v3
BEFORE INSERT OR UPDATE OR DELETE ON public.forpromotional_atomic_variant_shadow
FOR EACH ROW EXECUTE FUNCTION public.pe_forpromotional_guard_row_v3();
DROP TRIGGER IF EXISTS pe_forpromotional_cost_guard_v3 ON public.forpromotional_atomic_cost_shadow;
CREATE TRIGGER pe_forpromotional_cost_guard_v3
BEFORE INSERT OR UPDATE OR DELETE ON public.forpromotional_atomic_cost_shadow
FOR EACH ROW EXECUTE FUNCTION public.pe_forpromotional_guard_row_v3();
DROP TRIGGER IF EXISTS pe_forpromotional_exception_guard_v3 ON public.forpromotional_atomic_exceptions;
CREATE TRIGGER pe_forpromotional_exception_guard_v3
BEFORE INSERT OR UPDATE OR DELETE ON public.forpromotional_atomic_exceptions
FOR EACH ROW EXECUTE FUNCTION public.pe_forpromotional_guard_row_v3();

CREATE OR REPLACE FUNCTION public.pe_forpromotional_bind_snapshot_v3(
  p_candidate_id uuid, p_fingerprint_version integer, p_fingerprint text,
  p_record_count integer, p_unique_count integer, p_duplicate_count integer,
  p_offset integer, p_manifest jsonb DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_candidate public.forpromotional_atomic_candidates%ROWTYPE;
BEGIN
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates
  WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND OR (v_candidate.status <> 'building'
       AND NOT (v_candidate.api_complete AND v_candidate.status IN ('certified','active','superseded')))
     OR v_candidate.api_fingerprint_version IS DISTINCT FROM 3
     OR p_fingerprint_version IS DISTINCT FROM 3 OR p_fingerprint IS NULL
     OR p_fingerprint !~ '^[0-9a-f]{64}$' OR p_offset IS NULL OR p_offset < 0
     OR p_unique_count IS NULL OR p_offset >= p_unique_count THEN
    RAISE EXCEPTION 'invalid or legacy snapshot candidate';
  END IF;
  IF v_candidate.api_expected_source_fingerprint IS NULL THEN
    IF p_offset <> 0 OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array'
       OR v_candidate.api_complete OR v_candidate.api_source_fingerprint IS NOT NULL
       OR v_candidate.api_record_count IS NOT NULL OR v_candidate.api_unique_variant_count IS NOT NULL
       OR v_candidate.api_duplicate_record_count IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_variant_shadow WHERE candidate_id = p_candidate_id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cost_shadow WHERE candidate_id = p_candidate_id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_exceptions WHERE candidate_id = p_candidate_id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_local_absences WHERE candidate_id = p_candidate_id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_snapshot_variants WHERE candidate_id = p_candidate_id) THEN
      RAISE EXCEPTION 'first page requires a new empty candidate and full manifest';
    END IF;
    INSERT INTO public.forpromotional_atomic_snapshot_variants (
      candidate_id, variant_key, variant_hash, api_occurrences, fingerprint_version, source_fingerprint
    )
    SELECT p_candidate_id, m.variant_key, m.variant_hash, m.api_occurrences,
           p_fingerprint_version, p_fingerprint
    FROM jsonb_to_recordset(p_manifest) AS m(variant_key text, variant_hash text, api_occurrences integer);
    PERFORM public.pe_forpromotional_assert_manifest_v3(
      p_candidate_id, p_fingerprint_version, p_fingerprint, p_record_count, p_unique_count, p_duplicate_count
    );
    UPDATE public.forpromotional_atomic_candidates
    SET api_expected_source_fingerprint = p_fingerprint, api_source_fingerprint = p_fingerprint,
        api_record_count = p_record_count, api_unique_variant_count = p_unique_count,
        api_duplicate_record_count = p_duplicate_count, updated_at = now()
    WHERE id = p_candidate_id;
  ELSE
    IF v_candidate.api_expected_source_fingerprint IS DISTINCT FROM p_fingerprint
       OR v_candidate.api_source_fingerprint IS DISTINCT FROM p_fingerprint
       OR v_candidate.api_record_count IS DISTINCT FROM p_record_count
       OR v_candidate.api_unique_variant_count IS DISTINCT FROM p_unique_count
       OR v_candidate.api_duplicate_record_count IS DISTINCT FROM p_duplicate_count THEN
      RAISE EXCEPTION 'snapshot changed between pages';
    END IF;
  END IF;
  RETURN jsonb_build_object('complete', v_candidate.api_complete);
END
$fn$;

CREATE OR REPLACE FUNCTION public.pe_forpromotional_complete_snapshot_v3(
  p_candidate_id uuid, p_fingerprint_version integer, p_fingerprint text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_candidate public.forpromotional_atomic_candidates%ROWTYPE;
BEGIN
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates
  WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND OR (v_candidate.status <> 'building'
       AND NOT (v_candidate.api_complete AND v_candidate.status IN ('certified','active','superseded')))
     OR v_candidate.api_fingerprint_version IS DISTINCT FROM p_fingerprint_version
     OR p_fingerprint_version IS DISTINCT FROM 3 OR p_fingerprint IS NULL
     OR v_candidate.api_expected_source_fingerprint IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION 'snapshot completion binding mismatch';
  END IF;
  IF v_candidate.api_complete THEN RETURN jsonb_build_object('complete', true, 'idempotent', true); END IF;
  -- The candidate trigger verifies the snapshot before completion.
  UPDATE public.forpromotional_atomic_candidates
  SET api_complete = true, api_completed_at = now(), updated_at = now()
  WHERE id = p_candidate_id;
  PERFORM public.pe_forpromotional_reconcile_candidate_v1(p_candidate_id);
  RETURN jsonb_build_object('complete', true, 'idempotent', false);
END
$fn$;

-- The existing certification and activation RPCs retain the commercial logic.
-- The candidate trigger rechecks this contract before either state transition.
REVOKE ALL ON FUNCTION public.pe_forpromotional_sha256_v3(text),
  public.pe_forpromotional_canonical_json_v3(jsonb),
  public.pe_forpromotional_variant_hash_v3(text,jsonb),
  public.pe_forpromotional_identity_part_v3(jsonb,text),
  public.pe_forpromotional_variant_key_v3(jsonb),
  public.pe_forpromotional_number_v3(jsonb),
  public.pe_forpromotional_js_trim_v3(text),
  public.pe_forpromotional_api_number_v3(jsonb),
  public.pe_forpromotional_enabled_flag_v3(jsonb),
  public.pe_forpromotional_resolve_api_cost_v3(jsonb),
  public.pe_forpromotional_assert_manifest_v3(uuid,integer,text,integer,integer,integer),
  public.pe_forpromotional_assert_variant_v3(public.forpromotional_atomic_variant_shadow,public.forpromotional_atomic_candidates),
  public.pe_forpromotional_assert_cost_v3(public.forpromotional_atomic_cost_shadow,public.forpromotional_atomic_candidates),
  public.pe_forpromotional_assert_candidate_v3(uuid),
  public.pe_forpromotional_guard_candidate_v3(), public.pe_forpromotional_guard_row_v3(),
  public.pe_forpromotional_bind_snapshot_v3(uuid,integer,text,integer,integer,integer,integer,jsonb),
  public.pe_forpromotional_complete_snapshot_v3(uuid,integer,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pe_forpromotional_bind_snapshot_v3(uuid,integer,text,integer,integer,integer,integer,jsonb),
  public.pe_forpromotional_complete_snapshot_v3(uuid,integer,text) TO service_role;

-- Capture the installed definitions and permissions for a guarded rollback.
UPDATE public.forpromotional_certification_v3_installation
SET function_hashes = (
      SELECT jsonb_object_agg(p.proname, md5(pg_get_functiondef(p.oid) || COALESCE(p.proacl::text, '')))
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = ANY(ARRAY['pe_forpromotional_sha256_v3', 'pe_forpromotional_canonical_json_v3', 'pe_forpromotional_variant_hash_v3', 'pe_forpromotional_identity_part_v3', 'pe_forpromotional_variant_key_v3', 'pe_forpromotional_number_v3', 'pe_forpromotional_js_trim_v3', 'pe_forpromotional_api_number_v3', 'pe_forpromotional_enabled_flag_v3', 'pe_forpromotional_resolve_api_cost_v3', 'pe_forpromotional_assert_manifest_v3', 'pe_forpromotional_assert_variant_v3', 'pe_forpromotional_assert_cost_v3', 'pe_forpromotional_assert_candidate_v3', 'pe_forpromotional_guard_candidate_v3', 'pe_forpromotional_guard_row_v3', 'pe_forpromotional_bind_snapshot_v3', 'pe_forpromotional_complete_snapshot_v3']::text[])
    ),
    trigger_hashes = (
      SELECT jsonb_object_agg(t.tgname, md5(pg_get_triggerdef(t.oid, true) || ':' || t.tgenabled::text))
      FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgname = ANY(ARRAY['pe_forpromotional_candidate_guard_v3', 'pe_forpromotional_variant_guard_v3', 'pe_forpromotional_cost_guard_v3', 'pe_forpromotional_exception_guard_v3']::text[])
    )
WHERE contract = 'forpromotional-certification-v3-r1';

UPDATE public.forpromotional_certification_v3_installation
SET manifest_schema_hash = (
  SELECT md5(jsonb_build_object(
    'owner', c.relowner::text, 'acl', c.relacl::text, 'rls', c.relrowsecurity,
    'force_rls', c.relforcerowsecurity, 'options', c.reloptions,
    'columns', (SELECT jsonb_agg(jsonb_build_array(a.attnum, a.attname,
       format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
       a.attcollation::text, pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
       WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
    'constraints', (SELECT jsonb_agg(jsonb_build_array(k.conname, pg_get_constraintdef(k.oid, true))
       ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid = c.oid),
    'indexes', (SELECT jsonb_agg(pg_get_indexdef(i.indexrelid) ORDER BY i.indexrelid)
       FROM pg_index i WHERE i.indrelid = c.oid),
    'triggers', (SELECT jsonb_agg(jsonb_build_array(t.tgname, pg_get_triggerdef(t.oid, true), t.tgenabled::text)
       ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal),
    'rules', (SELECT jsonb_agg(pg_get_ruledef(r.oid, true) ORDER BY r.rulename)
       FROM pg_rewrite r WHERE r.ev_class = c.oid),
    'policies', (SELECT jsonb_agg(jsonb_build_array(p.polname, p.polcmd::text, p.polpermissive,
       p.polroles::text, pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
       ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid = c.oid)
  )::text)
  FROM pg_class c WHERE c.oid = 'public.forpromotional_atomic_snapshot_variants'::regclass
) WHERE contract = 'forpromotional-certification-v3-r1';

COMMIT;
