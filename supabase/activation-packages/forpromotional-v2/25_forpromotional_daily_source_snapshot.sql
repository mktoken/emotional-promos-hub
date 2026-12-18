-- PROPOSAL ONLY. Install after 22, with automatic workers paused. Retain 24 for manual recovery.
-- No cron changes or activation are performed by this script.
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0));
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state
      WHERE provider_code = 'forpromotional' AND NOT automatic_enabled FOR UPDATE)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status = 'running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates WHERE status IN ('building','certified')) THEN
    RAISE EXCEPTION 'pause automatic cycle and close unfinished work before installation';
  END IF;
END
$guard$;

-- Keep the previous health threshold for guarded rollback.
CREATE TABLE public.forpromotional_atomic_daily_policy_backup (
  singleton boolean PRIMARY KEY CHECK (singleton),
  previous_stale_after interval NOT NULL,
  daily_stale_after interval NOT NULL,
  function_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  table_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.forpromotional_atomic_daily_policy_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forpromotional_atomic_daily_policy_backup FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO public.forpromotional_atomic_daily_policy_backup(singleton, previous_stale_after, daily_stale_after)
  SELECT true, stale_after, interval '36 hours' FROM public.forpromotional_atomic_cycle_state
  WHERE provider_code = 'forpromotional';
UPDATE public.forpromotional_atomic_cycle_state SET stale_after = interval '36 hours', updated_at = now()
  WHERE provider_code = 'forpromotional';

-- A durable claim is made before the external request. An uncertain or failed
-- fetch is never retried for the same candidate.
CREATE TABLE public.forpromotional_atomic_source_claims (
  candidate_id uuid PRIMARY KEY REFERENCES public.forpromotional_atomic_candidates(id),
  claim_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  claimed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.forpromotional_atomic_source_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forpromotional_atomic_source_claims FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.pe_forpromotional_claim_source_v1(p_candidate_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_candidate public.forpromotional_atomic_candidates%ROWTYPE; v_claim uuid;
BEGIN
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates
    WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND OR v_candidate.status <> 'building' OR v_candidate.api_complete
     OR v_candidate.api_expected_source_fingerprint IS NOT NULL THEN
    RETURN jsonb_build_object('acquired', false);
  END IF;
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_source_claims WHERE candidate_id = p_candidate_id) THEN
    RETURN jsonb_build_object('acquired', false);
  END IF;
  INSERT INTO public.forpromotional_atomic_source_claims(candidate_id)
    VALUES (p_candidate_id) RETURNING claim_id INTO v_claim;
  RETURN jsonb_build_object('acquired', true, 'claim_id', v_claim);
END
$fn$;

CREATE TABLE public.forpromotional_atomic_source_snapshots (
  candidate_id uuid PRIMARY KEY REFERENCES public.forpromotional_atomic_candidates(id),
  claim_id uuid NOT NULL,
  capture_payload_hash text NOT NULL CHECK (capture_payload_hash ~ '^[0-9a-f]{64}$'),
  fingerprint_version integer NOT NULL CHECK (fingerprint_version = 3),
  source_fingerprint text NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  record_count integer NOT NULL CHECK (record_count > 0),
  unique_count integer NOT NULL CHECK (unique_count > 0),
  duplicate_count integer NOT NULL CHECK (duplicate_count >= 0),
  captured_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK (record_count::bigint = unique_count::bigint + duplicate_count::bigint)
);
CREATE TABLE public.forpromotional_atomic_source_snapshot_rows (
  candidate_id uuid NOT NULL REFERENCES public.forpromotional_atomic_source_snapshots(candidate_id),
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  variant_key text NOT NULL,
  source_items jsonb NOT NULL CHECK (jsonb_typeof(source_items) = 'array' AND jsonb_array_length(source_items) > 0),
  PRIMARY KEY (candidate_id, ordinal),
  UNIQUE (candidate_id, variant_key)
);
ALTER TABLE public.forpromotional_atomic_source_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forpromotional_atomic_source_snapshot_rows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forpromotional_atomic_source_snapshots,
  public.forpromotional_atomic_source_snapshot_rows FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.pe_forpromotional_capture_source_v1(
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

CREATE FUNCTION public.pe_forpromotional_read_source_v1(
  p_candidate_id uuid, p_offset integer, p_limit integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_source public.forpromotional_atomic_source_snapshots%ROWTYPE;
  v_candidate public.forpromotional_atomic_candidates%ROWTYPE;
  v_expected integer;
  v_count integer;
  v_records jsonb;
BEGIN
  IF p_offset IS NULL OR p_offset < 0 OR p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'invalid source pagination';
  END IF;
  SELECT * INTO v_candidate FROM public.forpromotional_atomic_candidates WHERE id = p_candidate_id;
  IF NOT FOUND OR (v_candidate.status <> 'building' AND NOT
       (v_candidate.api_complete AND v_candidate.status IN ('certified','active','superseded'))) THEN
    RAISE EXCEPTION 'candidate not eligible for source read';
  END IF;
  SELECT * INTO v_source FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id = p_candidate_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF v_candidate.api_fingerprint_version IS DISTINCT FROM v_source.fingerprint_version
     OR v_candidate.api_expected_source_fingerprint IS DISTINCT FROM v_source.source_fingerprint
     OR v_candidate.api_source_fingerprint IS DISTINCT FROM v_source.source_fingerprint
     OR v_candidate.api_record_count IS DISTINCT FROM v_source.record_count
     OR v_candidate.api_unique_variant_count IS DISTINCT FROM v_source.unique_count
     OR v_candidate.api_duplicate_record_count IS DISTINCT FROM v_source.duplicate_count
     OR p_offset >= v_source.unique_count THEN
    RAISE EXCEPTION 'source binding or offset mismatch';
  END IF;
  v_expected := least(p_limit, v_source.unique_count - p_offset);
  IF v_candidate.api_complete THEN
    v_records := '[]'::jsonb;
  ELSE
    SELECT count(*)::integer INTO v_count
    FROM public.forpromotional_atomic_source_snapshot_rows
    WHERE candidate_id = p_candidate_id AND ordinal >= p_offset
      AND ordinal::bigint < p_offset::bigint + v_expected;
    IF v_count <> v_expected THEN RAISE EXCEPTION 'incomplete source page'; END IF;
    SELECT coalesce(jsonb_agg(r.value ORDER BY s.ordinal, r.ord), '[]'::jsonb) INTO v_records
    FROM public.forpromotional_atomic_source_snapshot_rows AS s
    CROSS JOIN LATERAL jsonb_array_elements(s.source_items) WITH ORDINALITY AS r(value, ord)
    WHERE s.candidate_id = p_candidate_id AND s.ordinal >= p_offset
      AND s.ordinal::bigint < p_offset::bigint + v_expected;
  END IF;
  RETURN jsonb_build_object('found', true, 'fingerprint_version', v_source.fingerprint_version,
    'source_fingerprint', v_source.source_fingerprint, 'record_count', v_source.record_count,
    'unique_count', v_source.unique_count, 'duplicate_count', v_source.duplicate_count,
    'page_variant_count', v_expected, 'complete', v_candidate.api_complete, 'records', v_records);
END
$fn$;

CREATE FUNCTION public.pe_forpromotional_complete_source_v1(p_candidate_id uuid, p_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE v_source public.forpromotional_atomic_source_snapshots%ROWTYPE; v_result jsonb;
BEGIN
  PERFORM 1 FROM public.forpromotional_atomic_candidates WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'candidate not found'; END IF;
  SELECT * INTO v_source FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id = p_candidate_id;
  IF NOT FOUND OR v_source.source_fingerprint IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION 'source completion mismatch';
  END IF;
  v_result := public.pe_forpromotional_complete_snapshot_v3(p_candidate_id, 3, p_fingerprint);
  IF v_result->>'complete' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'V3 completion not confirmed'; END IF;
  -- V3 keeps the raw evidence in the shadow rows. Retain only source metadata here.
  DELETE FROM public.forpromotional_atomic_source_snapshot_rows WHERE candidate_id = p_candidate_id;
  DELETE FROM public.forpromotional_atomic_source_claims WHERE candidate_id = p_candidate_id;
  UPDATE public.forpromotional_atomic_source_snapshots SET completed_at = coalesce(completed_at, now())
    WHERE candidate_id = p_candidate_id;
  RETURN v_result;
END
$fn$;

-- Checks every five minutes, but allows at most one successful cycle per
-- Mexico City calendar day and up to three attempts, spaced by 15 minutes.
CREATE FUNCTION public.pe_forpromotional_cycle_begin_daily_v1(p_idempotency_key text, p_trigger text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_state public.forpromotional_atomic_cycle_state%ROWTYPE;
  v_day date := (now() AT TIME ZONE 'America/Mexico_City')::date;
  v_attempts bigint;
  v_last_attempt timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0));
  SELECT * INTO v_state FROM public.forpromotional_atomic_cycle_state
    WHERE provider_code = 'forpromotional' FOR UPDATE;
  IF NOT FOUND OR v_state.automatic_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true, 'reason', 'automatic_cycle_disabled');
  END IF;
  IF (v_state.last_success_at AT TIME ZONE 'America/Mexico_City')::date = v_day THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true, 'reason', 'daily_cycle_already_completed');
  END IF;
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status = 'running') THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true, 'reason', 'cycle_in_progress');
  END IF;
  SELECT count(*), max(started_at) INTO v_attempts, v_last_attempt
  FROM public.forpromotional_atomic_cycle_runs
  WHERE (started_at AT TIME ZONE 'America/Mexico_City')::date = v_day;
  IF v_attempts >= 3 THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true, 'reason', 'daily_attempt_limit');
  END IF;
  IF v_last_attempt IS NOT NULL AND now() < v_last_attempt + interval '15 minutes' THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true, 'reason', 'retry_backoff');
  END IF;
  RETURN public.pe_forpromotional_cycle_begin_v1(p_idempotency_key, p_trigger);
END
$fn$;

REVOKE ALL ON FUNCTION public.pe_forpromotional_claim_source_v1(uuid),
  public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb),
  public.pe_forpromotional_read_source_v1(uuid,integer,integer),
  public.pe_forpromotional_complete_source_v1(uuid,text),
  public.pe_forpromotional_cycle_begin_daily_v1(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pe_forpromotional_claim_source_v1(uuid),
  public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb),
  public.pe_forpromotional_read_source_v1(uuid,integer,integer),
  public.pe_forpromotional_complete_source_v1(uuid,text),
  public.pe_forpromotional_cycle_begin_daily_v1(text,text) TO service_role;

-- Fingerprint catalog definitions and privileges without reading table data.
CREATE FUNCTION public.pe_forpromotional_source_table_state_v1(p_table regclass)
RETURNS jsonb LANGUAGE sql STABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT jsonb_build_object('state', encode(sha256(convert_to(jsonb_build_object(
    'table', jsonb_build_array(c.oid, c.relnamespace, c.relname, c.relkind::text,
      c.relpersistence::text, c.relowner, c.relacl::text, c.relrowsecurity,
      c.relforcerowsecurity, c.relreplident::text, c.relam, c.reltablespace,
      c.reloptions, c.relispartition),
    'columns', coalesce((SELECT jsonb_agg(jsonb_build_array(a.attnum, a.attname,
      a.atttypid, a.atttypmod, a.attndims, a.attnotnull, a.attidentity::text,
      a.attgenerated::text, a.attcollation, a.attstorage::text, a.attcompression::text,
      a.attstattarget, a.attacl::text, a.attoptions, pg_get_expr(d.adbin, d.adrelid)) ORDER BY a.attnum)
      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '[]'::jsonb),
    'constraints', coalesce((SELECT jsonb_agg(jsonb_build_array(k.oid, k.conname,
      pg_get_constraintdef(k.oid), k.convalidated, k.condeferrable, k.condeferred) ORDER BY k.oid)
      FROM pg_constraint k WHERE k.conrelid = c.oid), '[]'::jsonb),
    'indexes', coalesce((SELECT jsonb_agg(jsonb_build_array(i.indexrelid,
      pg_get_indexdef(i.indexrelid), i.indisvalid, i.indisready, i.indislive,
      i.indisreplident, ic.reloptions, ic.reltablespace) ORDER BY i.indexrelid)
      FROM pg_index i JOIN pg_class ic ON ic.oid = i.indexrelid WHERE i.indrelid = c.oid), '[]'::jsonb),
    'triggers', coalesce((SELECT jsonb_agg(jsonb_build_array(t.oid, pg_get_triggerdef(t.oid),
      t.tgenabled::text) ORDER BY t.oid) FROM pg_trigger t WHERE t.tgrelid = c.oid), '[]'::jsonb),
    'policies', coalesce((SELECT jsonb_agg(jsonb_build_array(p.oid, p.polname, p.polcmd::text,
      p.polpermissive, p.polroles::text, pg_get_expr(p.polqual, p.polrelid),
      pg_get_expr(p.polwithcheck, p.polrelid)) ORDER BY p.oid)
      FROM pg_policy p WHERE p.polrelid = c.oid), '[]'::jsonb),
    'rules', coalesce((SELECT jsonb_agg(jsonb_build_array(r.oid, pg_get_ruledef(r.oid)) ORDER BY r.oid)
      FROM pg_rewrite r WHERE r.ev_class = c.oid), '[]'::jsonb),
    'inheritance', coalesce((SELECT jsonb_agg(jsonb_build_array(h.inhrelid, h.inhparent,
      h.inhseqno, h.inhdetachpending) ORDER BY h.inhrelid, h.inhseqno)
      FROM pg_inherits h WHERE h.inhrelid = c.oid OR h.inhparent = c.oid), '[]'::jsonb)
  )::text, 'UTF8')), 'hex'),
    -- GRANT can update catalog ACLs despite an ACCESS EXCLUSIVE table lock.
    -- Keep a schema-independent permission fingerprint for the final check.
    'permissions', encode(sha256(convert_to(jsonb_build_array(c.relowner, c.relacl::text,
      coalesce((SELECT jsonb_agg(jsonb_build_array(a.attnum, a.attacl::text) ORDER BY a.attnum)
        FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
        '[]'::jsonb))::text, 'UTF8')), 'hex')
  ) FROM pg_class c WHERE c.oid = p_table AND c.relkind = 'r';
$fn$;
REVOKE ALL ON FUNCTION public.pe_forpromotional_source_table_state_v1(regclass)
  FROM PUBLIC, anon, authenticated, service_role;

-- Record the installed definitions and privileges for guarded rollback.
DO $record$
DECLARE v_signatures text[] := ARRAY[
    'public.pe_forpromotional_claim_source_v1(uuid)',
    'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)',
    'public.pe_forpromotional_read_source_v1(uuid,integer,integer)',
    'public.pe_forpromotional_complete_source_v1(uuid,text)',
    'public.pe_forpromotional_cycle_begin_daily_v1(text,text)',
    'public.pe_forpromotional_source_table_state_v1(regclass)'
  ];
  v_tables text[] := ARRAY[
    'forpromotional_atomic_daily_policy_backup',
    'forpromotional_atomic_source_claims',
    'forpromotional_atomic_source_snapshots',
    'forpromotional_atomic_source_snapshot_rows'
  ];
  v_hashes jsonb;
  v_table_hashes jsonb;
BEGIN
  SELECT jsonb_object_agg(x.signature, encode(sha256(convert_to(
    pg_get_functiondef(p.oid) || ':' || coalesce(p.proacl::text, '') || ':' || p.proowner::text, 'UTF8'
  )), 'hex')) INTO v_hashes
  FROM unnest(v_signatures) AS x(signature)
  JOIN pg_proc p ON p.oid = to_regprocedure(x.signature);
  IF (SELECT count(*) FROM jsonb_object_keys(v_hashes)) <> cardinality(v_signatures) THEN
    RAISE EXCEPTION 'could not record installed function definitions';
  END IF;
  SELECT jsonb_object_agg(t.name, public.pe_forpromotional_source_table_state_v1(
    to_regclass('public.' || t.name))) INTO v_table_hashes
  FROM unnest(v_tables) AS t(name);
  IF (SELECT count(*) FROM jsonb_each_text(v_table_hashes) WHERE value IS NOT NULL) <> cardinality(v_tables) THEN
    RAISE EXCEPTION 'could not record installed table definitions';
  END IF;
  UPDATE public.forpromotional_atomic_daily_policy_backup
    SET function_hashes = v_hashes, table_hashes = v_table_hashes WHERE singleton;
END
$record$;

COMMIT;
