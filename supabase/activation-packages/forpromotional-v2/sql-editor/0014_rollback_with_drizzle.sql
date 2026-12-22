-- SQL Editor review: etapa 0014. Execute this entire DO block once.
-- Payload is the exact UTF-8 Drizzle migration; history and DDL share one transaction.
DO $pe_editor_14$
DECLARE
  v_payload constant text := $pe_payload_14$-- 0014 — Compensating migration for 0013 — Restore the exact 0012 capture definition and its guarded fingerprint.
-- Drizzle records this optional migration with its own hash and timestamp.
-- Apply in a migration transaction with the ForPromotional automatic cycle paused.
-- Updates the recorded definition fingerprint. Pricing, cron and timeouts remain unchanged.
-- 0012's guarded rollback uses the updated function fingerprint.
DO $migration$
DECLARE
  v_signature constant text := 'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)';
  v_oid oid;
  v_expected text;
  v_definition text;
  v_before_definition text;
  v_after_definition text;
  v_before_source text;
  v_after_source text;
  v_acl text;
  v_after_acl text;
  v_owner oid;
  v_after_owner oid;
  v_actual text;
  v_search_path text := pg_catalog.current_setting('search_path');
BEGIN
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog, public, pg_temp', true);
  IF NOT pg_try_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0)) THEN
    RAISE EXCEPTION 'ForPromotional cycle lock is held';
  END IF;
  LOCK TABLE public.forpromotional_atomic_candidates,
    public.forpromotional_atomic_cycle_runs, public.forpromotional_atomic_cycle_state,
    public.forpromotional_atomic_daily_policy_backup IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state
                 WHERE provider_code = 'forpromotional' AND NOT automatic_enabled)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status = 'running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates
                WHERE status IN ('building', 'certified')) THEN
    RAISE EXCEPTION 'pause automatic cycle and close unfinished candidates before 0013 change';
  END IF;
  SELECT function_hashes->>v_signature INTO v_expected
  FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton FOR UPDATE;
  IF v_expected IS NULL THEN RAISE EXCEPTION 'missing 0012 function evidence'; END IF;
  v_oid := to_regprocedure(v_signature);
  IF v_oid IS NULL OR to_regprocedure('public.pe_forpromotional_capture_source_v1_0013_guard(uuid,uuid,text,jsonb,jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'capture function missing or guard name occupied';
  END IF;

  -- Rename inside this transaction to lock the function before validating it.
  ALTER FUNCTION public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb) RENAME TO pe_forpromotional_capture_source_v1_0013_guard;
  SELECT pg_get_functiondef(p.oid), p.prosrc, p.proacl::text, p.proowner
    INTO v_definition, v_before_source, v_acl, v_owner FROM pg_proc p WHERE p.oid = v_oid;
  IF left(v_definition, length('CREATE OR REPLACE FUNCTION public.pe_forpromotional_capture_source_v1_0013_guard(')) IS DISTINCT FROM 'CREATE OR REPLACE FUNCTION public.pe_forpromotional_capture_source_v1_0013_guard(' THEN
    RAISE EXCEPTION 'unexpected capture definition header';
  END IF;
  v_before_definition := 'CREATE OR REPLACE FUNCTION public.pe_forpromotional_capture_source_v1(' || substr(v_definition, length('CREATE OR REPLACE FUNCTION public.pe_forpromotional_capture_source_v1_0013_guard(') + 1);
  v_actual := encode(sha256(convert_to(v_before_definition || ':' || coalesce(v_acl, '')
                                      || ':' || v_owner::text, 'UTF8')), 'hex');
  IF v_actual IS DISTINCT FROM v_expected OR
     encode(sha256(convert_to(v_before_source, 'UTF8')), 'hex') IS DISTINCT FROM '0aca80866b2333fd9232f790498666b1983ef637ed563bd8eb6dce79db2dbe00' THEN
    RAISE EXCEPTION 'capture function definition or permissions changed';
  END IF;
  ALTER FUNCTION public.pe_forpromotional_capture_source_v1_0013_guard(uuid,uuid,text,jsonb,jsonb)
    RENAME TO pe_forpromotional_capture_source_v1;

  EXECUTE $definition$
CREATE OR REPLACE FUNCTION public.pe_forpromotional_capture_source_v1(
  p_candidate_id uuid, p_claim_id uuid, p_fingerprint text, p_records jsonb, p_manifest jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_existing public.forpromotional_atomic_source_snapshots%ROWTYPE;
  v_records integer;
  v_unique integer;
  v_inserted integer;
  v_payload_hash text;
BEGIN
  IF jsonb_typeof(p_records) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array'
     OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid source capture';
  END IF;
  v_records := jsonb_array_length(p_records);
  v_unique := jsonb_array_length(p_manifest);
  IF v_unique < 1 OR v_records < v_unique THEN RAISE EXCEPTION 'invalid source counts'; END IF;
  -- Bind retries to the exact captured payload, even after raw pages are removed.
  v_payload_hash := encode(sha256(convert_to(jsonb_build_array(p_records, p_manifest)::text, 'UTF8')), 'hex');

  -- The candidate lock serializes first capture, retries and completion.
  PERFORM 1 FROM public.forpromotional_atomic_candidates WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'candidate not found'; END IF;
  SELECT * INTO v_existing FROM public.forpromotional_atomic_source_snapshots
    WHERE candidate_id = p_candidate_id;
  IF FOUND THEN
    IF v_existing.source_fingerprint IS DISTINCT FROM p_fingerprint
       OR v_existing.claim_id IS DISTINCT FROM p_claim_id
       OR v_existing.capture_payload_hash IS DISTINCT FROM v_payload_hash
       OR v_existing.record_count <> v_records OR v_existing.unique_count <> v_unique THEN
      RAISE EXCEPTION 'source capture differs from existing snapshot';
    END IF;
    RETURN jsonb_build_object('ok', true, 'idempotent', true);
  END IF;

  IF p_claim_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.forpromotional_atomic_source_claims
    WHERE candidate_id = p_candidate_id AND claim_id = p_claim_id
  ) THEN RAISE EXCEPTION 'source claim not confirmed'; END IF;

  -- The existing V3 binder checks the manifest hash and binds the candidate.
  PERFORM public.pe_forpromotional_bind_snapshot_v3(
    p_candidate_id, 3, p_fingerprint, v_records, v_unique, v_records - v_unique, 0, p_manifest
  );
  INSERT INTO public.forpromotional_atomic_source_snapshots
    (candidate_id, claim_id, capture_payload_hash, fingerprint_version, source_fingerprint,
     record_count, unique_count, duplicate_count)
  VALUES (p_candidate_id, p_claim_id, v_payload_hash, 3, p_fingerprint,
          v_records, v_unique, v_records - v_unique);

  -- Preserve the manifest order produced by the same TypeScript reconciler.
  -- Recompute each raw-record hash in SQL before accepting its page.
  WITH grouped AS (
    SELECT public.pe_forpromotional_variant_key_v3(r.value) AS variant_key,
           jsonb_agg(r.value ORDER BY r.ord) AS items, count(*) AS occurrences
    FROM jsonb_array_elements(p_records) WITH ORDINALITY AS r(value, ord)
    GROUP BY public.pe_forpromotional_variant_key_v3(r.value)
  ), manifest AS (
    SELECT m.value, m.ord FROM jsonb_array_elements(p_manifest) WITH ORDINALITY AS m(value, ord)
  )
  INSERT INTO public.forpromotional_atomic_source_snapshot_rows
    (candidate_id, ordinal, variant_key, source_items)
  SELECT p_candidate_id, (m.ord - 1)::integer, g.variant_key, g.items
  FROM manifest AS m JOIN grouped AS g ON g.variant_key = m.value->>'variant_key'
  WHERE g.occurrences = (m.value->>'api_occurrences')::integer
    AND public.pe_forpromotional_variant_hash_v3(g.variant_key, g.items) = m.value->>'variant_hash';
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted <> v_unique THEN RAISE EXCEPTION 'raw source does not match V3 manifest'; END IF;
  RETURN jsonb_build_object('ok', true, 'idempotent', false);
END
$fn$;
$definition$;

  SELECT pg_get_functiondef(p.oid), p.prosrc, p.proacl::text, p.proowner
    INTO v_after_definition, v_after_source, v_after_acl, v_after_owner
  FROM pg_proc p WHERE p.oid = v_oid;
  IF encode(sha256(convert_to(v_after_source, 'UTF8')), 'hex') IS DISTINCT FROM 'de78f3259b4cbe121b3b3d93d5f6d7a0f08a6dbe7aff380aa74a40508ee58ac9'
     OR v_after_acl IS DISTINCT FROM v_acl OR v_after_owner IS DISTINCT FROM v_owner
     OR replace(v_after_definition, v_after_source, v_before_source) IS DISTINCT FROM v_before_definition THEN
    RAISE EXCEPTION 'unexpected capture definition or permissions after replacement';
  END IF;
  v_actual := encode(sha256(convert_to(v_after_definition || ':' || coalesce(v_after_acl, '')
                                      || ':' || v_after_owner::text, 'UTF8')), 'hex');
  UPDATE public.forpromotional_atomic_daily_policy_backup
  SET function_hashes = jsonb_set(function_hashes, ARRAY[v_signature], to_jsonb(v_actual), false)
  WHERE singleton AND function_hashes->>v_signature = v_expected;
  IF NOT FOUND THEN RAISE EXCEPTION '0012 function evidence changed'; END IF;
  PERFORM pg_catalog.set_config('search_path', v_search_path, true);
END
$migration$;
$pe_payload_14$;
  v_before constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"]]$pe_history$::jsonb;
  v_after constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["eee5562d10d3b826630545f269961ab0d1e37d68cdfd1463ae7e4147b6008c30","1797573660000"]]$pe_history$::jsonb;
  v_history jsonb;
  v_sequence text;
  v_search_path text := pg_catalog.current_setting('search_path');
  v_row_security text := pg_catalog.current_setting('row_security');
  v_lock_timeout text := pg_catalog.current_setting('lock_timeout');
BEGIN
  PERFORM pg_catalog.set_config('search_path','pg_catalog, public, pg_temp',true);
  PERFORM pg_catalog.set_config('row_security','off',true);
  PERFORM pg_catalog.set_config('lock_timeout','5s',true);
  IF pg_catalog.to_regclass('drizzle.__drizzle_migrations') IS NULL THEN
    RAISE EXCEPTION 'Missing Drizzle migration ledger';
  END IF;
  IF NOT pg_catalog.has_schema_privilege(current_user,'drizzle','USAGE')
     OR NOT pg_catalog.has_table_privilege(current_user,'drizzle.__drizzle_migrations','SELECT')
     OR NOT pg_catalog.has_table_privilege(current_user,'drizzle.__drizzle_migrations','INSERT') THEN
    RAISE EXCEPTION 'Editor role cannot read and insert the Drizzle ledger';
  END IF;
  v_sequence := pg_catalog.pg_get_serial_sequence('drizzle.__drizzle_migrations','id');
  IF v_sequence IS NULL OR NOT (pg_catalog.has_sequence_privilege(current_user,v_sequence,'USAGE')
      OR pg_catalog.has_sequence_privilege(current_user,v_sequence,'UPDATE')) THEN
    RAISE EXCEPTION 'Editor role cannot use the Drizzle id sequence';
  END IF;
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('pe_forpromotional_editor_0013_v1',0)) THEN
    RAISE EXCEPTION 'Another ForPromotional editor migration is running';
  END IF;
  LOCK TABLE drizzle.__drizzle_migrations IN ACCESS EXCLUSIVE MODE NOWAIT;
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) INTO v_history
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 16) AS m;
  IF v_history IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION 'Drizzle history does not match the required pre-stage history';
  END IF;
  IF encode(sha256(convert_to(v_payload,'UTF8')),'hex') IS DISTINCT FROM 'eee5562d10d3b826630545f269961ab0d1e37d68cdfd1463ae7e4147b6008c30' THEN
    RAISE EXCEPTION 'Migration payload SHA-256 mismatch';
  END IF;
  EXECUTE v_payload;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('eee5562d10d3b826630545f269961ab0d1e37d68cdfd1463ae7e4147b6008c30',1797573660000);
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) INTO v_history
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 16) AS m;
  IF v_history IS DISTINCT FROM v_after THEN
    RAISE EXCEPTION 'Drizzle history does not match the required post-stage history';
  END IF;
  PERFORM pg_catalog.set_config('lock_timeout',v_lock_timeout,true);
  PERFORM pg_catalog.set_config('row_security',v_row_security,true);
  PERFORM pg_catalog.set_config('search_path',v_search_path,true);
  RAISE NOTICE 'ForPromotional 0014: payload and Drizzle ledger verified';
END
$pe_editor_14$;
