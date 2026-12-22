-- Guarded reversal of the revised SQL 22 installation.
-- Stop V3 writers and disable the automatic cycle before an authorized rollback.
-- The private archive and installation ledger remain as evidence.
BEGIN;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_install public.forpromotional_certification_v3_installation%ROWTYPE;
  v_name text; v_hash text; v_count integer;
  v_functions text[] := ARRAY['pe_forpromotional_sha256_v3', 'pe_forpromotional_canonical_json_v3', 'pe_forpromotional_variant_hash_v3', 'pe_forpromotional_identity_part_v3', 'pe_forpromotional_variant_key_v3', 'pe_forpromotional_number_v3', 'pe_forpromotional_js_trim_v3', 'pe_forpromotional_api_number_v3', 'pe_forpromotional_enabled_flag_v3', 'pe_forpromotional_resolve_api_cost_v3', 'pe_forpromotional_assert_manifest_v3', 'pe_forpromotional_assert_variant_v3', 'pe_forpromotional_assert_cost_v3', 'pe_forpromotional_assert_candidate_v3', 'pe_forpromotional_guard_candidate_v3', 'pe_forpromotional_guard_row_v3', 'pe_forpromotional_bind_snapshot_v3', 'pe_forpromotional_complete_snapshot_v3']::text[];
  v_triggers text[] := ARRAY['pe_forpromotional_candidate_guard_v3', 'pe_forpromotional_variant_guard_v3', 'pe_forpromotional_cost_guard_v3', 'pe_forpromotional_exception_guard_v3']::text[];
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0))
     OR NOT pg_try_advisory_xact_lock(hashtextextended('catalog_price_v2_release_pointer', 0)) THEN
    RAISE EXCEPTION 'rollback stopped: an automatic cycle or release operation is running';
  END IF;
  LOCK TABLE public.forpromotional_certification_v3_installation,
    public.forpromotional_atomic_candidates, public.forpromotional_atomic_variant_shadow,
    public.forpromotional_atomic_cost_shadow, public.forpromotional_atomic_exceptions,
    public.forpromotional_atomic_snapshot_variants, public.forpromotional_atomic_local_absences,
    public.forpromotional_atomic_restore_meta, public.forpromotional_atomic_restore_rows
    IN ACCESS EXCLUSIVE MODE NOWAIT;
  LOCK TABLE public.forpromotional_atomic_cycle_runs, public.forpromotional_atomic_cycle_state,
    public.catalog_price_v2_releases IN SHARE ROW EXCLUSIVE MODE NOWAIT;

  SELECT * INTO STRICT v_install FROM public.forpromotional_certification_v3_installation
  WHERE contract = 'forpromotional-certification-v3-r1';
  IF v_install.rolled_back_at IS NOT NULL OR NOT (v_install.function_hashes ?& v_functions)
     OR NOT (v_install.trigger_hashes ?& v_triggers)
     OR (SELECT count(*) FROM jsonb_object_keys(v_install.function_hashes)) <> cardinality(v_functions)
     OR (SELECT count(*) FROM jsonb_object_keys(v_install.trigger_hashes)) <> cardinality(v_triggers) THEN
    RAISE EXCEPTION 'rollback stopped: installation record is incomplete or already reversed';
  END IF;

  FOREACH v_name IN ARRAY v_functions LOOP
    SELECT count(*)::integer, min(md5(pg_get_functiondef(p.oid) || COALESCE(p.proacl::text, '')))
    INTO v_count, v_hash
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = v_name;
    IF v_count <> 1 OR v_hash IS DISTINCT FROM v_install.function_hashes->>v_name THEN
      RAISE EXCEPTION 'rollback stopped: function definition or permissions changed: %', v_name;
    END IF;
  END LOOP;
  FOREACH v_name IN ARRAY v_triggers LOOP
    SELECT count(*)::integer, min(md5(pg_get_triggerdef(t.oid, true) || ':' || t.tgenabled::text))
    INTO v_count, v_hash FROM pg_trigger t
    WHERE NOT t.tgisinternal AND t.tgname = v_name;
    IF v_count <> 1 OR v_hash IS DISTINCT FROM v_install.trigger_hashes->>v_name THEN
      RAISE EXCEPTION 'rollback stopped: trigger definition changed: %', v_name;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state WHERE automatic_enabled)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status = 'running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates
                WHERE api_fingerprint_version = 3 AND status IN ('building','certified','active'))
     OR EXISTS (
       SELECT 1 FROM public.forpromotional_atomic_candidates c
       JOIN public.catalog_price_v2_releases r ON r.generation_id = c.catalog_generation_id
       WHERE c.api_fingerprint_version = 3 AND r.is_current
     ) THEN
    RAISE EXCEPTION 'rollback stopped: automatic cycle or V3 candidate is still in use';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.forpromotional_atomic_candidates
    WHERE api_expected_source_fingerprint IS NOT NULL AND api_fingerprint_version IS DISTINCT FROM 3
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT candidate_id, fingerprint_version, source_fingerprint FROM public.forpromotional_atomic_variant_shadow
      UNION ALL
      SELECT candidate_id, fingerprint_version, source_fingerprint FROM public.forpromotional_atomic_cost_shadow
      UNION ALL
      SELECT candidate_id, fingerprint_version, source_fingerprint FROM public.forpromotional_atomic_exceptions
      UNION ALL
      SELECT candidate_id, fingerprint_version, source_fingerprint FROM public.forpromotional_atomic_snapshot_variants
    ) s LEFT JOIN public.forpromotional_atomic_candidates c ON c.id = s.candidate_id
    WHERE (s.fingerprint_version IS NOT NULL OR s.source_fingerprint IS NOT NULL)
      AND (c.api_fingerprint_version IS DISTINCT FROM 3 OR s.fingerprint_version IS DISTINCT FROM 3
           OR s.source_fingerprint IS DISTINCT FROM c.api_expected_source_fingerprint)
  ) THEN
    RAISE EXCEPTION 'rollback stopped: unowned or inconsistent snapshot evidence';
  END IF;

  -- Dropping a column may automatically remove local indexes or constraints.
  -- Only the default installed on api_fingerprint_version is expected.
  IF EXISTS (
    WITH wanted(table_name, column_name, type_oid) AS (
      VALUES
        ('forpromotional_atomic_candidates','api_fingerprint_version','integer'::regtype::oid),
        ('forpromotional_atomic_candidates','api_expected_source_fingerprint','text'::regtype::oid),
        ('forpromotional_atomic_variant_shadow','fingerprint_version','integer'::regtype::oid),
        ('forpromotional_atomic_variant_shadow','source_fingerprint','text'::regtype::oid),
        ('forpromotional_atomic_cost_shadow','fingerprint_version','integer'::regtype::oid),
        ('forpromotional_atomic_cost_shadow','source_fingerprint','text'::regtype::oid),
        ('forpromotional_atomic_exceptions','fingerprint_version','integer'::regtype::oid),
        ('forpromotional_atomic_exceptions','source_fingerprint','text'::regtype::oid)
    ), cols AS (
      SELECT w.*, c.oid AS relid, a.attnum, a.atttypid, a.attnotnull, d.oid AS default_oid,
             pg_get_expr(d.adbin, d.adrelid) AS default_expr
      FROM wanted w LEFT JOIN pg_namespace n ON n.nspname = 'public'
      LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = w.table_name
      LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = w.column_name AND NOT a.attisdropped
      LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    )
    SELECT 1 FROM cols c
    WHERE c.attnum IS NULL OR c.atttypid IS DISTINCT FROM c.type_oid OR c.attnotnull
       OR (c.table_name = 'forpromotional_atomic_candidates' AND c.column_name = 'api_fingerprint_version'
           AND c.default_expr IS DISTINCT FROM '3')
       OR (NOT (c.table_name = 'forpromotional_atomic_candidates' AND c.column_name = 'api_fingerprint_version')
           AND c.default_oid IS NOT NULL)
       OR EXISTS (
         SELECT 1 FROM pg_depend d
         WHERE d.refclassid = 'pg_class'::regclass AND d.refobjid = c.relid AND d.refobjsubid = c.attnum
           AND NOT (d.classid = 'pg_attrdef'::regclass AND d.objid = COALESCE(c.default_oid, 0))
       )
  ) THEN
    RAISE EXCEPTION 'rollback stopped: snapshot columns have unexpected definitions or dependencies';
  END IF;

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
  INTO v_hash;
  IF v_hash IS DISTINCT FROM v_install.manifest_schema_hash THEN
    RAISE EXCEPTION 'rollback stopped: manifest schema or permissions changed';
  END IF;

  IF (SELECT count(*) FROM pg_attribute
      WHERE attrelid = 'public.forpromotional_atomic_snapshot_variants'::regclass
        AND attnum > 0 AND NOT attisdropped) <> 6
     OR (SELECT count(*) FROM pg_constraint
         WHERE conrelid = 'public.forpromotional_atomic_snapshot_variants'::regclass
           AND contype IN ('p','f','c','u','x')) <> 6
     OR EXISTS (SELECT 1 FROM pg_index
                WHERE indrelid = 'public.forpromotional_atomic_snapshot_variants'::regclass AND NOT indisprimary)
     OR EXISTS (SELECT 1 FROM pg_trigger
                WHERE tgrelid = 'public.forpromotional_atomic_snapshot_variants'::regclass AND NOT tgisinternal)
     OR EXISTS (SELECT 1 FROM pg_policy
                WHERE polrelid = 'public.forpromotional_atomic_snapshot_variants'::regclass)
     OR to_regclass('public.forpromotional_certification_v3_rollback_archive') IS NOT NULL THEN
    RAISE EXCEPTION 'rollback stopped: manifest or archive schema has changed';
  END IF;
END
$guard$;

CREATE TABLE public.forpromotional_certification_v3_rollback_archive (
  installation_id uuid NOT NULL,
  candidate_id uuid,
  record_kind text NOT NULL,
  record_key text NOT NULL,
  payload jsonb NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (installation_id, record_kind, record_key)
);
ALTER TABLE public.forpromotional_certification_v3_rollback_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.forpromotional_certification_v3_rollback_archive
  FROM PUBLIC, anon, authenticated, service_role;

-- Keep complete private evidence before removing the V3 columns or manifest.
INSERT INTO public.forpromotional_certification_v3_rollback_archive
  (installation_id, candidate_id, record_kind, record_key, payload)
SELECT i.installation_id, NULL, 'installation', 'installation', to_jsonb(i)
FROM public.forpromotional_certification_v3_installation i;
INSERT INTO public.forpromotional_certification_v3_rollback_archive
  (installation_id, candidate_id, record_kind, record_key, payload)
SELECT i.installation_id, c.id, 'candidate', c.id::text, to_jsonb(c)
FROM public.forpromotional_certification_v3_installation i
CROSS JOIN public.forpromotional_atomic_candidates c WHERE c.api_fingerprint_version = 3;
INSERT INTO public.forpromotional_certification_v3_rollback_archive
  (installation_id, candidate_id, record_kind, record_key, payload)
SELECT i.installation_id, c.id, x.kind, c.id::text || ':' || x.key, x.payload
FROM public.forpromotional_certification_v3_installation i
CROSS JOIN public.forpromotional_atomic_candidates c
CROSS JOIN LATERAL (
  SELECT 'manifest'::text AS kind, m.variant_key AS key, to_jsonb(m) AS payload
  FROM public.forpromotional_atomic_snapshot_variants m WHERE m.candidate_id = c.id
  UNION ALL
  SELECT 'variant', v.id::text, to_jsonb(v)
  FROM public.forpromotional_atomic_variant_shadow v WHERE v.candidate_id = c.id
  UNION ALL
  SELECT 'cost', s.id::text, to_jsonb(s)
  FROM public.forpromotional_atomic_cost_shadow s WHERE s.candidate_id = c.id
  UNION ALL
  SELECT 'exception', e.id::text, to_jsonb(e)
  FROM public.forpromotional_atomic_exceptions e WHERE e.candidate_id = c.id
  UNION ALL
  SELECT 'absence', a.id::text, to_jsonb(a)
  FROM public.forpromotional_atomic_local_absences a WHERE a.candidate_id = c.id
  UNION ALL
  SELECT 'restore_meta', r.candidate_id::text, to_jsonb(r)
  FROM public.forpromotional_atomic_restore_meta r WHERE r.candidate_id = c.id
  UNION ALL
  SELECT 'restore_row', r.scale_id::text || ':' || r.stock_id::text, to_jsonb(r)
  FROM public.forpromotional_atomic_restore_rows r WHERE r.candidate_id = c.id
  UNION ALL
  SELECT 'cycle_run', r.id::text, to_jsonb(r)
  FROM public.forpromotional_atomic_cycle_runs r WHERE r.candidate_id = c.id
) x
-- Keys for manifests and restore rows are only unique within a candidate.
WHERE c.api_fingerprint_version = 3;

DROP TRIGGER pe_forpromotional_candidate_guard_v3 ON public.forpromotional_atomic_candidates RESTRICT;
DROP TRIGGER pe_forpromotional_variant_guard_v3 ON public.forpromotional_atomic_variant_shadow RESTRICT;
DROP TRIGGER pe_forpromotional_cost_guard_v3 ON public.forpromotional_atomic_cost_shadow RESTRICT;
DROP TRIGGER pe_forpromotional_exception_guard_v3 ON public.forpromotional_atomic_exceptions RESTRICT;

DO $drop_functions$
DECLARE v_function regprocedure; v_name text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['pe_forpromotional_sha256_v3', 'pe_forpromotional_canonical_json_v3', 'pe_forpromotional_variant_hash_v3', 'pe_forpromotional_identity_part_v3', 'pe_forpromotional_variant_key_v3', 'pe_forpromotional_number_v3', 'pe_forpromotional_js_trim_v3', 'pe_forpromotional_api_number_v3', 'pe_forpromotional_enabled_flag_v3', 'pe_forpromotional_resolve_api_cost_v3', 'pe_forpromotional_assert_manifest_v3', 'pe_forpromotional_assert_variant_v3', 'pe_forpromotional_assert_cost_v3', 'pe_forpromotional_assert_candidate_v3', 'pe_forpromotional_guard_candidate_v3', 'pe_forpromotional_guard_row_v3', 'pe_forpromotional_bind_snapshot_v3', 'pe_forpromotional_complete_snapshot_v3']::text[] LOOP
    SELECT p.oid::regprocedure INTO STRICT v_function
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = v_name;
    EXECUTE format('DROP FUNCTION %s RESTRICT', v_function);
  END LOOP;
END
$drop_functions$;

DROP TABLE public.forpromotional_atomic_snapshot_variants RESTRICT;
ALTER TABLE public.forpromotional_atomic_candidates
  DROP COLUMN api_expected_source_fingerprint RESTRICT,
  DROP COLUMN api_fingerprint_version RESTRICT;
ALTER TABLE public.forpromotional_atomic_variant_shadow
  DROP COLUMN source_fingerprint RESTRICT, DROP COLUMN fingerprint_version RESTRICT;
ALTER TABLE public.forpromotional_atomic_cost_shadow
  DROP COLUMN source_fingerprint RESTRICT, DROP COLUMN fingerprint_version RESTRICT;
ALTER TABLE public.forpromotional_atomic_exceptions
  DROP COLUMN source_fingerprint RESTRICT, DROP COLUMN fingerprint_version RESTRICT;
UPDATE public.forpromotional_certification_v3_installation SET rolled_back_at = now()
WHERE contract = 'forpromotional-certification-v3-r1';
COMMIT;
