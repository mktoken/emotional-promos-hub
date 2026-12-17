-- Manual psql recovery. Never scheduled or installed as an RPC.
-- Requires an independently stopped worker and paused automatic cycle.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TEMP TABLE pe_recovery_input (
  run_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  action text NOT NULL,
  worker_stopped boolean NOT NULL,
  incident_ref text NOT NULL,
  receipt jsonb
) ON COMMIT DROP;

INSERT INTO pe_recovery_input (run_id, candidate_id, action, worker_stopped, incident_ref)
VALUES (:'run_id'::uuid, :'candidate_id'::uuid, :'action', :'worker_stopped'::boolean, :'incident_ref');

DO $recovery$
DECLARE
  i record;
  r public.forpromotional_atomic_cycle_runs%ROWTYPE;
  c public.forpromotional_atomic_candidates%ROWTYPE;
  s public.forpromotional_atomic_cycle_state%ROWTYPE;
  g public.catalog_price_cache_v2_generations%ROWTYPE;
  current_release public.catalog_price_v2_releases%ROWTYPE;
  finish_receipt jsonb;
  recovery_result jsonb;
  staged_count bigint;
  restore_count bigint;
  final_status text;
BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'postgres operator required'; END IF;
  SELECT * INTO STRICT i FROM pg_temp.pe_recovery_input;
  IF NOT i.worker_stopped OR length(btrim(i.incident_ref)) NOT BETWEEN 8 AND 200
     OR i.action NOT IN ('abort_before_activation', 'confirm_after_activation') THEN
    RAISE EXCEPTION 'explicit worker stop, action and incident reference required';
  END IF;

  -- Same lock order as begin, certification and activation.
  PERFORM pg_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('catalog_price_v2_release_pointer', 0));

  SELECT * INTO STRICT s FROM public.forpromotional_atomic_cycle_state
  WHERE provider_code = 'forpromotional' FOR UPDATE;
  IF s.automatic_enabled OR s.status <> 'disabled' THEN
    RAISE EXCEPTION 'automatic cycle must be paused before recovery';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'catalog-stock-refresh-forpromotional' AND active) THEN
    RAISE EXCEPTION 'ForPromotional cron must be paused before recovery';
  END IF;

  SELECT * INTO STRICT r FROM public.forpromotional_atomic_cycle_runs
  WHERE id = i.run_id FOR UPDATE;
  SELECT * INTO STRICT c FROM public.forpromotional_atomic_candidates
  WHERE id = i.candidate_id FOR UPDATE;
  IF r.status <> 'running' OR r.candidate_id IS DISTINCT FROM c.id
     OR c.cycle_run_id IS DISTINCT FROM r.id THEN
    RAISE EXCEPTION 'run and candidate must be linked and run must be running';
  END IF;
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs
             WHERE status = 'running' AND id <> r.id)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates
                WHERE status IN ('building','certified') AND id <> c.id) THEN
    RAISE EXCEPTION 'another unfinished cycle or candidate exists';
  END IF;

  SELECT * INTO STRICT g FROM public.catalog_price_cache_v2_generations
  WHERE id = c.catalog_generation_id FOR UPDATE;
  IF (SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current) <> 1 THEN
    RAISE EXCEPTION 'exactly one current release required';
  END IF;
  SELECT * INTO STRICT current_release FROM public.catalog_price_v2_releases
  WHERE is_current FOR UPDATE;

  IF i.action = 'abort_before_activation' THEN
    IF c.status NOT IN ('building','certified','failed') OR c.activated_at IS NOT NULL
       OR g.status NOT IN ('running','certified','failed')
       OR current_release.generation_id IS DISTINCT FROM c.base_generation_id
       OR EXISTS (SELECT 1 FROM public.catalog_price_v2_releases WHERE generation_id = g.id)
       OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_restore_meta WHERE candidate_id = c.id) THEN
      RAISE EXCEPTION 'candidate cannot be safely aborted before activation';
    END IF;
    UPDATE public.forpromotional_atomic_candidates
    SET status = 'failed', updated_at = now(),
        validation_report = coalesce(validation_report, '{}'::jsonb) ||
          jsonb_build_object('manual_recovery', jsonb_build_object('incident_ref', i.incident_ref, 'action', i.action))
    WHERE id = c.id;
    UPDATE public.catalog_price_cache_v2_generations
    SET status = 'failed', completed_at = coalesce(completed_at, now()), updated_at = now()
    WHERE id = g.id;
    final_status := 'failed';
  ELSE
    IF c.status <> 'active' OR c.activated_at IS NULL OR c.certified_at IS NULL OR NOT c.api_complete
       OR current_release.generation_id IS DISTINCT FROM g.id
       OR g.status <> 'certified'
       OR NOT EXISTS (
         SELECT 1 FROM public.forpromotional_atomic_restore_meta m
         JOIN public.catalog_price_v2_releases old_release ON old_release.id = m.old_release_id
         WHERE m.candidate_id = c.id AND m.old_generation_id = c.base_generation_id
           AND old_release.generation_id = c.base_generation_id)
       OR NOT EXISTS (SELECT 1 FROM public.provider_pricing_rules
                      WHERE rule_set_id = c.rule_set_id AND provider_code = 'forpromotional' AND cost_factor = 1.0000)
       OR NOT EXISTS (SELECT 1 FROM public.pricing_policy_flags
                      WHERE policy_key = c.policy_key AND enabled AND policy_version = c.policy_version) THEN
      RAISE EXCEPTION 'activation cannot be confirmed from candidate, release and restore evidence';
    END IF;
    PERFORM public.pe_forpromotional_assert_candidate_v3(c.id);
    SELECT count(*) INTO staged_count FROM public.forpromotional_atomic_cost_shadow WHERE candidate_id = c.id;
    SELECT count(*) INTO restore_count FROM public.forpromotional_atomic_restore_rows WHERE candidate_id = c.id;
    IF staged_count = 0 OR restore_count <> staged_count OR EXISTS (
      SELECT 1 FROM public.forpromotional_atomic_cost_shadow x
      LEFT JOIN public.forpromotional_atomic_restore_rows b ON b.candidate_id = x.candidate_id
        AND b.scale_id = x.scale_id AND b.stock_id = x.stock_id
      WHERE x.candidate_id = c.id AND b.candidate_id IS NULL
    ) OR EXISTS (
      SELECT 1 FROM public.forpromotional_atomic_cost_shadow x
      LEFT JOIN public.producto_precio_escalas p ON p.id = x.scale_id AND p.proveedor_id = c.provider_id
      LEFT JOIN public.producto_proveedor_stock t ON t.id = x.stock_id AND t.proveedor_id = c.provider_id
      WHERE x.candidate_id = c.id AND (
        p.id IS NULL OR t.id IS NULL OR p.unit_cost IS DISTINCT FROM x.unit_cost
        OR p.currency IS DISTINCT FROM x.currency OR p.source_field IS DISTINCT FROM x.source_field
        OR t.cantidad IS DISTINCT FROM x.stock_qty OR t.disponibilidad IS DISTINCT FROM x.stock_status
      )
    ) THEN
      RAISE EXCEPTION 'activation evidence or live values differ, manual investigation required';
    END IF;
    final_status := 'succeeded';
  END IF;

  recovery_result := coalesce(r.result, '{}'::jsonb) || jsonb_build_object(
    'manual_recovery', jsonb_build_object('action', i.action, 'incident_ref', i.incident_ref,
      'candidate_id', c.id, 'worker_stopped_attested', true, 'recorded_at', now()));
  finish_receipt := public.pe_forpromotional_cycle_finish_v1(
    r.id, final_status, recovery_result,
    CASE WHEN final_status = 'failed' THEN 'Manual recovery: ' || i.incident_ref ELSE NULL END);
  IF finish_receipt->>'ok' IS DISTINCT FROM 'true'
     OR finish_receipt->>'run_id' IS DISTINCT FROM r.id::text
     OR finish_receipt->>'status' IS DISTINCT FROM final_status THEN
    RAISE EXCEPTION 'cycle finish not confirmed';
  END IF;
  UPDATE public.forpromotional_atomic_cycle_state SET status = 'disabled', updated_at = now()
  WHERE provider_code = 'forpromotional' AND NOT automatic_enabled;
  IF NOT FOUND THEN RAISE EXCEPTION 'paused state changed'; END IF;
  UPDATE pg_temp.pe_recovery_input SET receipt = jsonb_build_object(
    'run_id', r.id, 'candidate_id', c.id, 'status', final_status, 'automatic_enabled', false);
END
$recovery$;

SELECT receipt FROM pg_temp.pe_recovery_input;
COMMIT;
