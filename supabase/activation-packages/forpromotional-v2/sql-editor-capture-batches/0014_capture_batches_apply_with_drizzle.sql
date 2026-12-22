-- SQL Editor review: execute the complete block once, after stopping Edge workers.
-- Payload is the exact UTF-8 Drizzle migration; history and DDL share one transaction.
DO $pe_editor_14$
DECLARE
  v_payload constant text := $pe_payload_14$-- 0014 — Bounded ForPromotional source capture. Run as one transaction.
-- This uses the 0014 journal slot instead of the optional rollback of 0013.
-- Revert this path with the compensating 0015 migration.
DO $preflight$
DECLARE
  v_oid oid;
  v_hash text;
  v_expected text;
  v_name text;
  v_count integer;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1',0)) THEN
    RAISE EXCEPTION 'ForPromotional cycle lock is held';
  END IF;
  LOCK TABLE public.forpromotional_atomic_candidates, public.forpromotional_atomic_cycle_runs,
    public.forpromotional_atomic_cycle_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state
                 WHERE provider_code='forpromotional' AND NOT automatic_enabled)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status='running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates WHERE status IN ('building','certified')) THEN
    RAISE EXCEPTION 'pause automatic cycle and close unfinished candidates before 0014';
  END IF;
  v_oid := to_regprocedure('public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)');
  SELECT encode(sha256(convert_to(pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,'')||':'||
                    p.proowner::text,'UTF8')),'hex')
    INTO v_hash FROM pg_proc p WHERE p.oid=v_oid;
  SELECT function_hashes->>'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)'
    INTO v_expected FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton;
  IF v_oid IS NULL OR v_hash IS DISTINCT FROM v_expected
     OR (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=v_oid)
         IS DISTINCT FROM '0aca80866b2333fd9232f790498666b1983ef637ed563bd8eb6dce79db2dbe00' THEN
    RAISE EXCEPTION '0013 capture definition or permissions changed';
  END IF;
  -- The batch verifier depends on the installed V3 definitions and ACLs.
  FOREACH v_name IN ARRAY ARRAY[
    'pe_forpromotional_sha256_v3','pe_forpromotional_canonical_json_v3',
    'pe_forpromotional_variant_hash_v3','pe_forpromotional_variant_key_v3',
    'pe_forpromotional_assert_manifest_v3','pe_forpromotional_guard_candidate_v3',
    'pe_forpromotional_bind_snapshot_v3'
  ] LOOP
    SELECT count(*)::integer,min(md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')))
      INTO v_count,v_hash FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=v_name AND p.prokind='f';
    SELECT function_hashes->>v_name INTO v_expected
      FROM public.forpromotional_certification_v3_installation
      WHERE contract='forpromotional-certification-v3-r1' AND rolled_back_at IS NULL;
    IF v_count<>1 OR v_expected IS NULL OR v_hash IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'V3 dependency definition or permissions changed: %',v_name;
    END IF;
  END LOOP;
  IF to_regnamespace('pe_forpromotional_capture_v2_archive') IS NOT NULL THEN
    RAISE EXCEPTION 'capture v2 archive already exists';
  END IF;
END
$preflight$;

CREATE TABLE public.forpromotional_atomic_capture_v2_sessions (
  candidate_id uuid PRIMARY KEY REFERENCES public.forpromotional_atomic_candidates(id),
  claim_id uuid NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  record_count integer NOT NULL CHECK (record_count>0),
  unique_count integer NOT NULL CHECK (unique_count>0 AND unique_count<=record_count),
  manifest jsonb NOT NULL CHECK (jsonb_typeof(manifest)='array'),
  chunk_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  finalized boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.forpromotional_atomic_capture_v2_rows (
  candidate_id uuid NOT NULL REFERENCES public.forpromotional_atomic_capture_v2_sessions(candidate_id),
  ordinal integer NOT NULL CHECK (ordinal>=0),
  variant_key text NOT NULL,
  source_items jsonb NOT NULL CHECK (jsonb_typeof(source_items)='array' AND jsonb_array_length(source_items)>0),
  PRIMARY KEY(candidate_id,ordinal),
  UNIQUE(candidate_id,variant_key)
);
ALTER TABLE public.forpromotional_atomic_capture_v2_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forpromotional_atomic_capture_v2_rows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.forpromotional_atomic_capture_v2_sessions,
  public.forpromotional_atomic_capture_v2_rows FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.pe_forpromotional_capture_begin_v2(
  p_candidate_id uuid,p_claim_id uuid,p_fingerprint text,p_record_count integer,p_manifest jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $fn$
DECLARE
  c public.forpromotional_atomic_candidates%ROWTYPE;
  s public.forpromotional_atomic_capture_v2_sessions%ROWTYPE;
  n integer;
BEGIN
  IF jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' OR p_fingerprint IS NULL
     OR p_fingerprint !~ '^[0-9a-f]{64}$' OR p_record_count IS NULL OR p_claim_id IS NULL THEN
    RAISE EXCEPTION 'invalid capture session';
  END IF;
  n:=jsonb_array_length(p_manifest);
  IF n<1 OR p_record_count<n THEN RAISE EXCEPTION 'invalid capture counts'; END IF;
  SELECT * INTO c FROM public.forpromotional_atomic_candidates WHERE id=p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'candidate not found'; END IF;
  SELECT * INTO s FROM public.forpromotional_atomic_capture_v2_sessions WHERE candidate_id=p_candidate_id;
  IF FOUND THEN
    IF s.claim_id IS DISTINCT FROM p_claim_id OR s.fingerprint IS DISTINCT FROM p_fingerprint
       OR s.record_count IS DISTINCT FROM p_record_count OR s.manifest IS DISTINCT FROM p_manifest THEN
      RAISE EXCEPTION 'capture session differs from existing session';
    END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true,'finalized',s.finalized);
  END IF;
  IF c.status<>'building' OR c.api_complete OR NOT EXISTS (
     SELECT 1 FROM public.forpromotional_atomic_source_claims
     WHERE candidate_id=p_candidate_id AND claim_id=p_claim_id)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_source_snapshots WHERE candidate_id=p_candidate_id) THEN
    RAISE EXCEPTION 'capture claim or candidate not eligible';
  END IF;
  PERFORM public.pe_forpromotional_bind_snapshot_v3(
    p_candidate_id,3,p_fingerprint,p_record_count,n,p_record_count-n,0,p_manifest);
  INSERT INTO public.forpromotional_atomic_capture_v2_sessions
    (candidate_id,claim_id,fingerprint,record_count,unique_count,manifest)
    VALUES (p_candidate_id,p_claim_id,p_fingerprint,p_record_count,n,p_manifest);
  RETURN jsonb_build_object('ok',true,'idempotent',false,'finalized',false);
END
$fn$;

CREATE FUNCTION public.pe_forpromotional_capture_batch_v2(
  p_candidate_id uuid,p_claim_id uuid,p_fingerprint text,p_offset integer,p_records jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $fn$
DECLARE
  c public.forpromotional_atomic_candidates%ROWTYPE;
  s public.forpromotional_atomic_capture_v2_sessions%ROWTYPE;
  n integer;
  expected_records bigint;
  inserted integer;
  normalized jsonb;
  h text;
  old_hash text;
BEGIN
  IF p_offset IS NULL OR p_offset<0 OR p_offset%200<>0
     OR jsonb_typeof(p_records) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid capture batch';
  END IF;
  SELECT * INTO c FROM public.forpromotional_atomic_candidates WHERE id=p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'candidate not found'; END IF;
  SELECT * INTO s FROM public.forpromotional_atomic_capture_v2_sessions WHERE candidate_id=p_candidate_id;
  IF NOT FOUND OR s.claim_id IS DISTINCT FROM p_claim_id OR s.fingerprint IS DISTINCT FROM p_fingerprint
     OR p_offset>=s.unique_count THEN RAISE EXCEPTION 'capture session mismatch'; END IF;
  n:=least(200,s.unique_count-p_offset);
  h:=encode(sha256(convert_to(jsonb_build_array(p_offset,p_records)::text,'UTF8')),'hex');
  old_hash:=s.chunk_hashes->>p_offset::text;
  IF old_hash IS NOT NULL THEN
    IF old_hash IS DISTINCT FROM h THEN RAISE EXCEPTION 'capture batch differs from existing batch'; END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true);
  END IF;
  IF s.finalized OR c.status<>'building' OR c.api_complete OR NOT EXISTS (
    SELECT 1 FROM public.forpromotional_atomic_source_claims
    WHERE candidate_id=p_candidate_id AND claim_id=p_claim_id) THEN
    RAISE EXCEPTION 'capture batch not eligible';
  END IF;
  SELECT coalesce(sum((m.value->>'api_occurrences')::integer),0) INTO expected_records
  FROM jsonb_array_elements(s.manifest) WITH ORDINALITY m(value,ord)
  WHERE m.ord>p_offset AND m.ord<=p_offset+n;
  IF jsonb_array_length(p_records)<>expected_records THEN RAISE EXCEPTION 'capture batch count mismatch'; END IF;
  WITH grouped AS (
    SELECT public.pe_forpromotional_variant_key_v3(r.value) AS variant_key,
           jsonb_agg(r.value ORDER BY r.ord) AS items,count(*) AS occurrences
    FROM jsonb_array_elements(p_records) WITH ORDINALITY r(value,ord)
    GROUP BY public.pe_forpromotional_variant_key_v3(r.value)
  ), expected AS (
    SELECT (m.ord-1)::integer AS ordinal,m.value FROM jsonb_array_elements(s.manifest)
      WITH ORDINALITY m(value,ord) WHERE m.ord>p_offset AND m.ord<=p_offset+n
  )
  INSERT INTO public.forpromotional_atomic_capture_v2_rows(candidate_id,ordinal,variant_key,source_items)
  SELECT p_candidate_id,e.ordinal,g.variant_key,g.items
  FROM expected e JOIN grouped g ON g.variant_key=e.value->>'variant_key'
  JOIN public.forpromotional_atomic_snapshot_variants v
    ON v.candidate_id=p_candidate_id AND v.variant_key=g.variant_key
  WHERE v.variant_hash=e.value->>'variant_hash'
    AND v.api_occurrences=g.occurrences
    AND CASE WHEN g.occurrences=(e.value->>'api_occurrences')::integer
      THEN public.pe_forpromotional_variant_hash_v3(g.variant_key,g.items)=v.variant_hash ELSE false END;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  IF inserted<>n THEN RAISE EXCEPTION 'capture batch does not match V3 manifest'; END IF;
  SELECT jsonb_agg(r.value ORDER BY b.ordinal,r.ord) INTO normalized
    FROM public.forpromotional_atomic_capture_v2_rows b
    CROSS JOIN LATERAL jsonb_array_elements(b.source_items) WITH ORDINALITY r(value,ord)
    WHERE b.candidate_id=p_candidate_id AND b.ordinal>=p_offset AND b.ordinal<p_offset+n;
  IF normalized IS DISTINCT FROM p_records THEN RAISE EXCEPTION 'capture batch order mismatch'; END IF;
  UPDATE public.forpromotional_atomic_capture_v2_sessions
    SET chunk_hashes=jsonb_set(chunk_hashes,ARRAY[p_offset::text],to_jsonb(h),true)
    WHERE candidate_id=p_candidate_id;
  RETURN jsonb_build_object('ok',true,'idempotent',false);
END
$fn$;

CREATE FUNCTION public.pe_forpromotional_capture_finalize_v2(
  p_candidate_id uuid,p_claim_id uuid,p_fingerprint text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $fn$
DECLARE
  c public.forpromotional_atomic_candidates%ROWTYPE;
  s public.forpromotional_atomic_capture_v2_sessions%ROWTYPE;
  n bigint;
  records_count bigint;
  min_ord integer;
  max_ord integer;
  records jsonb;
  payload_hash text;
BEGIN
  SELECT * INTO c FROM public.forpromotional_atomic_candidates WHERE id=p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'candidate not found'; END IF;
  SELECT * INTO s FROM public.forpromotional_atomic_capture_v2_sessions WHERE candidate_id=p_candidate_id;
  IF NOT FOUND OR s.claim_id IS DISTINCT FROM p_claim_id OR s.fingerprint IS DISTINCT FROM p_fingerprint THEN
    RAISE EXCEPTION 'capture session mismatch';
  END IF;
  IF s.finalized THEN
    IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_source_snapshots
       WHERE candidate_id=p_candidate_id AND claim_id=p_claim_id AND source_fingerprint=p_fingerprint) THEN
      RAISE EXCEPTION 'finalized capture evidence missing';
    END IF;
    RETURN jsonb_build_object('ok',true,'idempotent',true);
  END IF;
  IF c.status<>'building' OR c.api_complete OR NOT EXISTS (
    SELECT 1 FROM public.forpromotional_atomic_source_claims
    WHERE candidate_id=p_candidate_id AND claim_id=p_claim_id) THEN
    RAISE EXCEPTION 'capture finalization not eligible';
  END IF;
  SELECT count(*),coalesce(sum(jsonb_array_length(source_items)),0),min(ordinal),max(ordinal)
    INTO n,records_count,min_ord,max_ord
    FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=p_candidate_id;
  IF n<>s.unique_count OR records_count<>s.record_count OR min_ord IS DISTINCT FROM 0
     OR max_ord IS DISTINCT FROM s.unique_count-1 THEN RAISE EXCEPTION 'capture batches incomplete'; END IF;
  PERFORM public.pe_forpromotional_assert_manifest_v3(p_candidate_id,3,p_fingerprint,
    s.record_count,s.unique_count,s.record_count-s.unique_count);
  SELECT jsonb_agg(r.value ORDER BY b.ordinal,r.ord) INTO records
    FROM public.forpromotional_atomic_capture_v2_rows b
    CROSS JOIN LATERAL jsonb_array_elements(b.source_items) WITH ORDINALITY r(value,ord)
    WHERE b.candidate_id=p_candidate_id;
  payload_hash:=encode(sha256(convert_to(jsonb_build_array(records,s.manifest)::text,'UTF8')),'hex');
  INSERT INTO public.forpromotional_atomic_source_snapshots
    (candidate_id,claim_id,capture_payload_hash,fingerprint_version,source_fingerprint,
     record_count,unique_count,duplicate_count)
    VALUES (p_candidate_id,p_claim_id,payload_hash,3,p_fingerprint,
            s.record_count,s.unique_count,s.record_count-s.unique_count);
  INSERT INTO public.forpromotional_atomic_source_snapshot_rows(candidate_id,ordinal,variant_key,source_items)
    SELECT candidate_id,ordinal,variant_key,source_items
    FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=p_candidate_id;
  DELETE FROM public.forpromotional_atomic_capture_v2_rows WHERE candidate_id=p_candidate_id;
  UPDATE public.forpromotional_atomic_capture_v2_sessions SET finalized=true WHERE candidate_id=p_candidate_id;
  RETURN jsonb_build_object('ok',true,'idempotent',false);
END
$fn$;

-- Close an interrupted candidate and its unpublished generation together.
CREATE FUNCTION public.pe_forpromotional_abort_candidate_v2(
  p_run_id uuid,p_candidate_id uuid,p_result jsonb,p_error text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $abort$
DECLARE
  c public.forpromotional_atomic_candidates%ROWTYPE;
  r public.forpromotional_atomic_cycle_runs%ROWTYPE;
  g public.catalog_price_cache_v2_generations%ROWTYPE;
  v_current uuid;
  v_receipt jsonb;
BEGIN
  IF p_run_id IS NULL OR p_candidate_id IS NULL OR jsonb_typeof(p_result) IS DISTINCT FROM 'object'
     OR nullif(trim(p_error),'') IS NULL THEN
    RAISE EXCEPTION 'invalid failed cycle closure';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1',0));
  PERFORM pg_advisory_xact_lock(hashtextextended('catalog_price_v2_release_pointer',0));
  SELECT * INTO r FROM public.forpromotional_atomic_cycle_runs WHERE id=p_run_id FOR UPDATE;
  IF NOT FOUND OR r.candidate_id IS DISTINCT FROM p_candidate_id THEN
    RAISE EXCEPTION 'run and candidate must be linked';
  END IF;
  SELECT * INTO c FROM public.forpromotional_atomic_candidates
    WHERE id=p_candidate_id AND cycle_run_id=p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'run and candidate must be linked'; END IF;
  SELECT * INTO STRICT g FROM public.catalog_price_cache_v2_generations
    WHERE id=c.catalog_generation_id FOR UPDATE;
  IF r.status='failed' AND c.status='failed' AND g.status='failed' THEN
    RETURN jsonb_build_object('ok',true,'run_id',r.id,'candidate_id',c.id,
                              'status','failed','generation_status','failed','idempotent',true);
  END IF;
  IF r.status<>'running' OR c.status NOT IN ('building','certified','failed')
     OR c.activated_at IS NOT NULL OR g.status NOT IN ('running','certified','failed')
     OR EXISTS (SELECT 1 FROM public.catalog_price_v2_releases WHERE generation_id=g.id)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_restore_meta WHERE candidate_id=c.id)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status='running' AND id<>r.id) THEN
    RAISE EXCEPTION 'candidate cannot be safely closed before activation';
  END IF;
  IF (SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current)<>1 THEN
    RAISE EXCEPTION 'exactly one current release required';
  END IF;
  SELECT generation_id INTO v_current FROM public.catalog_price_v2_releases WHERE is_current FOR UPDATE;
  IF v_current IS DISTINCT FROM c.base_generation_id THEN
    RAISE EXCEPTION 'base release changed before failed cycle closure';
  END IF;
  UPDATE public.forpromotional_atomic_candidates
    SET status='failed',updated_at=now(),
        validation_report=coalesce(validation_report,'{}'::jsonb) ||
          jsonb_build_object('automatic_cycle_failure',left(p_error,2000))
    WHERE id=c.id;
  UPDATE public.catalog_price_cache_v2_generations
    SET status='failed',completed_at=coalesce(completed_at,now()),updated_at=now() WHERE id=g.id;
  v_receipt:=public.pe_forpromotional_cycle_finish_v1(r.id,'failed',p_result,left(p_error,2000));
  IF v_receipt->>'ok' IS DISTINCT FROM 'true' OR v_receipt->>'run_id' IS DISTINCT FROM r.id::text
     OR v_receipt->>'status' IS DISTINCT FROM 'failed' THEN
    RAISE EXCEPTION 'failed cycle finish not confirmed';
  END IF;
  RETURN jsonb_build_object('ok',true,'run_id',r.id,'candidate_id',c.id,
                            'status','failed','generation_status','failed','idempotent',false);
END
$abort$;

-- Operator-only recovery. No age-based unlock or automatic invocation.
CREATE FUNCTION public.pe_forpromotional_recover_cycle_v2(
  p_run_id uuid,p_candidate_id uuid,p_action text,p_worker_stopped boolean,p_incident_ref text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $recover$
DECLARE
  r public.forpromotional_atomic_cycle_runs%ROWTYPE;
  c public.forpromotional_atomic_candidates%ROWTYPE;
  g public.catalog_price_cache_v2_generations%ROWTYPE;
  s public.forpromotional_atomic_cycle_state%ROWTYPE;
  current_release public.catalog_price_v2_releases%ROWTYPE;
  v_result jsonb;
  v_receipt jsonb;
  v_status text;
  v_staged bigint;
  v_restored bigint;
BEGIN
  IF p_run_id IS NULL OR p_candidate_id IS NULL OR p_worker_stopped IS DISTINCT FROM true
     OR p_incident_ref IS NULL OR length(btrim(p_incident_ref)) NOT BETWEEN 8 AND 200
     OR p_action IS NULL OR p_action NOT IN ('abort_before_activation','confirm_after_activation') THEN
    RAISE EXCEPTION 'explicit worker stop, action and incident reference required';
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1',0))
     OR NOT pg_try_advisory_xact_lock(hashtextextended('catalog_price_v2_release_pointer',0)) THEN
    RAISE EXCEPTION 'ForPromotional or release lock is held';
  END IF;
  SELECT * INTO STRICT s FROM public.forpromotional_atomic_cycle_state
    WHERE provider_code='forpromotional' FOR UPDATE NOWAIT;
  IF s.automatic_enabled OR s.status<>'disabled' THEN
    RAISE EXCEPTION 'automatic cycle must be paused before recovery';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='catalog-stock-refresh-forpromotional' AND active) THEN
    RAISE EXCEPTION 'ForPromotional cron must be paused before recovery';
  END IF;
  SELECT * INTO STRICT r FROM public.forpromotional_atomic_cycle_runs WHERE id=p_run_id FOR UPDATE NOWAIT;
  SELECT * INTO STRICT c FROM public.forpromotional_atomic_candidates WHERE id=p_candidate_id FOR UPDATE NOWAIT;
  IF jsonb_typeof(r.result) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'cycle result must be an object before recovery';
  END IF;
  IF r.candidate_id IS DISTINCT FROM c.id OR c.cycle_run_id IS DISTINCT FROM r.id THEN
    RAISE EXCEPTION 'run and candidate must be linked';
  END IF;
  IF r.status IN ('failed','succeeded')
     AND r.result->'manual_recovery'->>'incident_ref'=btrim(p_incident_ref)
     AND r.result->'manual_recovery'->>'action'=p_action
     AND ((p_action='abort_before_activation' AND r.status='failed' AND c.status='failed')
       OR (p_action='confirm_after_activation' AND r.status='succeeded' AND c.status='active')) THEN
    RETURN jsonb_build_object('ok',true,'run_id',r.id,'candidate_id',c.id,'status',r.status,
                              'automatic_enabled',false,'idempotent',true);
  END IF;
  IF r.status<>'running'
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status='running' AND id<>r.id)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates
                 WHERE status IN ('building','certified') AND id<>c.id) THEN
    RAISE EXCEPTION 'run must be running and no other unfinished cycle may exist';
  END IF;
  SELECT * INTO STRICT g FROM public.catalog_price_cache_v2_generations
    WHERE id=c.catalog_generation_id FOR UPDATE NOWAIT;
  IF (SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current)<>1 THEN
    RAISE EXCEPTION 'exactly one current release required';
  END IF;
  SELECT * INTO STRICT current_release FROM public.catalog_price_v2_releases WHERE is_current FOR UPDATE NOWAIT;
  v_result:=coalesce(r.result,'{}'::jsonb) || jsonb_build_object('manual_recovery',
    jsonb_build_object('action',p_action,'incident_ref',btrim(p_incident_ref),
      'candidate_id',c.id,'worker_stopped_attested',true,'recorded_at',now()));
  IF p_action='abort_before_activation' THEN
    IF c.status NOT IN ('building','certified','failed') OR c.activated_at IS NOT NULL
       OR g.status NOT IN ('running','certified','failed')
       OR current_release.generation_id IS DISTINCT FROM c.base_generation_id
       OR EXISTS (SELECT 1 FROM public.catalog_price_v2_releases WHERE generation_id=g.id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_restore_meta WHERE candidate_id=c.id) THEN
      RAISE EXCEPTION 'candidate cannot be safely aborted before activation';
    END IF;
    v_receipt:=public.pe_forpromotional_abort_candidate_v2(r.id,c.id,v_result,'Manual recovery: '||btrim(p_incident_ref));
    IF v_receipt->>'ok' IS DISTINCT FROM 'true' OR v_receipt->>'status' IS DISTINCT FROM 'failed'
       OR v_receipt->>'run_id' IS DISTINCT FROM r.id::text
       OR v_receipt->>'candidate_id' IS DISTINCT FROM c.id::text THEN
      RAISE EXCEPTION 'failed cycle recovery not confirmed';
    END IF;
    v_status:='failed';
  ELSE
    IF c.status<>'active' OR c.activated_at IS NULL OR c.certified_at IS NULL OR NOT c.api_complete
       OR current_release.generation_id IS DISTINCT FROM g.id OR g.status<>'certified'
       OR NOT EXISTS (
         SELECT 1 FROM public.forpromotional_atomic_restore_meta m
         JOIN public.catalog_price_v2_releases old_release ON old_release.id=m.old_release_id
         WHERE m.candidate_id=c.id AND m.old_generation_id=c.base_generation_id
           AND old_release.generation_id=c.base_generation_id)
       OR NOT EXISTS (SELECT 1 FROM public.provider_pricing_rules
                      WHERE rule_set_id=c.rule_set_id AND provider_code='forpromotional' AND cost_factor=1.0000)
       OR NOT EXISTS (SELECT 1 FROM public.pricing_policy_flags
                      WHERE policy_key=c.policy_key AND enabled AND policy_version=c.policy_version) THEN
      RAISE EXCEPTION 'activation cannot be confirmed from candidate, release and restore evidence';
    END IF;
    PERFORM public.pe_forpromotional_assert_candidate_v3(c.id);
    SELECT count(*) INTO v_staged FROM public.forpromotional_atomic_cost_shadow WHERE candidate_id=c.id;
    SELECT count(*) INTO v_restored FROM public.forpromotional_atomic_restore_rows WHERE candidate_id=c.id;
    IF v_staged=0 OR v_restored<>v_staged OR EXISTS (
      SELECT 1 FROM public.forpromotional_atomic_cost_shadow x
      LEFT JOIN public.forpromotional_atomic_restore_rows b ON b.candidate_id=x.candidate_id
        AND b.scale_id=x.scale_id AND b.stock_id=x.stock_id
      WHERE x.candidate_id=c.id AND b.candidate_id IS NULL
    ) OR EXISTS (
      SELECT 1 FROM public.forpromotional_atomic_cost_shadow x
      LEFT JOIN public.producto_precio_escalas p ON p.id=x.scale_id AND p.proveedor_id=c.provider_id
      LEFT JOIN public.producto_proveedor_stock t ON t.id=x.stock_id AND t.proveedor_id=c.provider_id
      WHERE x.candidate_id=c.id AND (p.id IS NULL OR t.id IS NULL
        OR p.unit_cost IS DISTINCT FROM x.unit_cost OR p.currency IS DISTINCT FROM x.currency
        OR p.source_field IS DISTINCT FROM x.source_field OR t.cantidad IS DISTINCT FROM x.stock_qty
        OR t.disponibilidad IS DISTINCT FROM x.stock_status)
    ) THEN RAISE EXCEPTION 'activation evidence or live values differ; manual investigation required'; END IF;
    v_receipt:=public.pe_forpromotional_cycle_finish_v1(r.id,'succeeded',v_result,NULL);
    IF v_receipt->>'ok' IS DISTINCT FROM 'true' OR v_receipt->>'run_id' IS DISTINCT FROM r.id::text
       OR v_receipt->>'status' IS DISTINCT FROM 'succeeded' THEN
      RAISE EXCEPTION 'activation recovery finish not confirmed';
    END IF;
    v_status:='succeeded';
  END IF;
  UPDATE public.forpromotional_atomic_cycle_state SET status='disabled',updated_at=now()
    WHERE provider_code='forpromotional' AND NOT automatic_enabled;
  IF NOT FOUND THEN RAISE EXCEPTION 'paused state changed'; END IF;
  RETURN jsonb_build_object('ok',true,'run_id',r.id,'candidate_id',c.id,'status',v_status,
                            'automatic_enabled',false,'idempotent',false);
END
$recover$;

REVOKE ALL ON FUNCTION public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text),
  public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb),
  public.pe_forpromotional_capture_batch_v2(uuid,uuid,text,integer,jsonb),
  public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text),
  public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb),
  public.pe_forpromotional_capture_batch_v2(uuid,uuid,text,integer,jsonb),
  public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text) TO service_role;

-- Recovery is deliberately unavailable to Edge/service_role.
REVOKE ALL ON FUNCTION public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)
  FROM PUBLIC,anon,authenticated,service_role;
DO $acl$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p CROSS JOIN LATERAL
      aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE p.oid='public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)'::regprocedure
      AND a.grantee<>p.proowner
  ) OR has_function_privilege('service_role',
    'public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)','EXECUTE') THEN
    RAISE EXCEPTION 'recovery function has unexpected grants';
  END IF;
END
$acl$;
$pe_payload_14$;
  v_before constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"]]$pe_history$::jsonb;
  v_after constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859","1797865200000"]]$pe_history$::jsonb;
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
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('pe_forpromotional_editor_migrations_v1',0)) THEN
    RAISE EXCEPTION 'Another ForPromotional editor migration is running';
  END IF;
  LOCK TABLE drizzle.__drizzle_migrations IN ACCESS EXCLUSIVE MODE NOWAIT;
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) INTO v_history
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 17) AS m;
  IF v_history IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION 'Drizzle history does not match the required pre-stage history';
  END IF;
  IF encode(sha256(convert_to(v_payload,'UTF8')),'hex') IS DISTINCT FROM '049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859' THEN
    RAISE EXCEPTION 'Migration payload SHA-256 mismatch';
  END IF;
  EXECUTE v_payload;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859',1797865200000);
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) INTO v_history
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 17) AS m;
  IF v_history IS DISTINCT FROM v_after THEN
    RAISE EXCEPTION 'Drizzle history does not match the required post-stage history';
  END IF;
  PERFORM pg_catalog.set_config('lock_timeout',v_lock_timeout,true);
  PERFORM pg_catalog.set_config('row_security',v_row_security,true);
  PERFORM pg_catalog.set_config('search_path',v_search_path,true);
  RAISE NOTICE 'ForPromotional 0014: payload and Drizzle ledger verified';
END
$pe_editor_14$;
