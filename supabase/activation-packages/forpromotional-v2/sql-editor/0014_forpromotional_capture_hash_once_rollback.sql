-- 0014 — Compensating migration for 0013 — Restore the exact 0012 capture definition and its guarded fingerprint.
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
