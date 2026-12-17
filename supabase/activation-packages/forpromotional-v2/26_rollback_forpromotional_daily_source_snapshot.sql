-- PROPOSAL ONLY. First pause the automatic cycle and stop/revert the new
-- Edge versions. This script does not deploy code or change cron.
BEGIN;
SET LOCAL lock_timeout = '2s';
SELECT pg_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1', 0));
-- Hold the tables stable from validation through the schema moves.
LOCK TABLE public.forpromotional_atomic_daily_policy_backup,
  public.forpromotional_atomic_source_claims, public.forpromotional_atomic_source_snapshots,
  public.forpromotional_atomic_source_snapshot_rows IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $guard$
DECLARE
  v_table text;
  v_table_actual jsonb;
  v_table_expected jsonb;
  v_column_locks text;
  v_tables text[] := ARRAY[
    'forpromotional_atomic_daily_policy_backup',
    'forpromotional_atomic_source_claims',
    'forpromotional_atomic_source_snapshots',
    'forpromotional_atomic_source_snapshot_rows'
  ];

BEGIN
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state
      WHERE provider_code = 'forpromotional' AND automatic_enabled) THEN
    RAISE EXCEPTION 'pause automatic cycle before rollback';
  END IF;
  IF EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status = 'running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates WHERE status IN ('building','certified')) THEN
    RAISE EXCEPTION 'unfinished cycle or candidate prevents rollback';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.forpromotional_atomic_daily_policy_backup b
    JOIN public.forpromotional_atomic_cycle_state s ON s.provider_code = 'forpromotional'
    WHERE b.singleton AND s.stale_after = b.daily_stale_after
  ) THEN RAISE EXCEPTION 'daily health threshold changed; review before rollback'; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys((SELECT table_hashes
      FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton))) <> cardinality(v_tables) THEN
    RAISE EXCEPTION 'rollback stopped: incomplete table definition evidence';
  END IF;
  FOREACH v_table IN ARRAY v_tables LOOP
    -- GRANT on columns can bypass table locks. Reapply each column's current
    -- statistics target to lock its catalog row until commit, without changing it.
    SELECT string_agg(format('ALTER COLUMN %I SET STATISTICS %s', a.attname, coalesce(a.attstattarget, -1)),
      ', ' ORDER BY a.attnum) INTO v_column_locks
    FROM pg_attribute a WHERE a.attrelid = to_regclass('public.' || v_table)
      AND a.attnum > 0 AND NOT a.attisdropped;
    IF v_column_locks IS NULL THEN RAISE EXCEPTION 'table columns missing: %', v_table; END IF;
    EXECUTE format('ALTER TABLE public.%I %s', v_table, v_column_locks);
    SELECT public.pe_forpromotional_source_table_state_v1(to_regclass('public.' || v_table)) INTO v_table_actual;
    SELECT table_hashes->v_table INTO v_table_expected
    FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton;
    IF v_table_actual IS NULL OR v_table_actual IS DISTINCT FROM v_table_expected THEN
      RAISE EXCEPTION 'table structure or permissions changed: %', v_table;
    END IF;
  END LOOP;
  UPDATE public.forpromotional_atomic_cycle_state s
    SET stale_after = b.previous_stale_after, updated_at = now()
    FROM public.forpromotional_atomic_daily_policy_backup b
    WHERE s.provider_code = 'forpromotional' AND b.singleton;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'pe_forpromotional_source_v1_archive') THEN
    RAISE EXCEPTION 'archive schema already exists';
  END IF;
END
$guard$;

-- Preserve captured evidence, including failed candidates, in a private schema.
CREATE SCHEMA pe_forpromotional_source_v1_archive;
REVOKE ALL ON SCHEMA pe_forpromotional_source_v1_archive FROM PUBLIC, anon, authenticated, service_role;
-- Moving each function locks its catalog row without changing its definition or ACL.
-- Validate the original fingerprint after the move, normalizing only the header.
DO $functions$
DECLARE
  v_signature text;
  v_oid oid;
  v_name name;
  v_definition text;
  v_header text;
  v_acl text;
  v_owner oid;
  v_actual text;
  v_expected text;
  v_signatures text[] := ARRAY[
    'public.pe_forpromotional_claim_source_v1(uuid)',
    'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)',
    'public.pe_forpromotional_read_source_v1(uuid,integer,integer)',
    'public.pe_forpromotional_complete_source_v1(uuid,text)',
    'public.pe_forpromotional_cycle_begin_daily_v1(text,text)',
    'public.pe_forpromotional_source_table_state_v1(regclass)'
  ];
BEGIN
  IF (SELECT count(*) FROM jsonb_object_keys((SELECT function_hashes
      FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton))) <> cardinality(v_signatures) THEN
    RAISE EXCEPTION 'rollback stopped: incomplete function definition evidence';
  END IF;
  FOREACH v_signature IN ARRAY v_signatures LOOP
    v_oid := to_regprocedure(v_signature)::oid;
    SELECT p.proname INTO v_name FROM pg_proc p WHERE p.oid = v_oid;
    IF v_oid IS NULL OR v_name IS NULL THEN
      RAISE EXCEPTION 'function definition or permissions changed: %', v_signature;
    END IF;
    EXECUTE format('ALTER FUNCTION %s SET SCHEMA %I', v_signature, 'pe_forpromotional_source_v1_archive');
    SELECT pg_get_functiondef(p.oid), p.proacl::text, p.proowner
      INTO v_definition, v_acl, v_owner FROM pg_proc p
      WHERE p.oid = v_oid AND p.pronamespace = 'pe_forpromotional_source_v1_archive'::regnamespace;
    v_header := format('CREATE OR REPLACE FUNCTION %I.%I(', 'pe_forpromotional_source_v1_archive', v_name);
    IF v_definition IS NULL OR left(v_definition, length(v_header)) <> v_header THEN
      RAISE EXCEPTION 'unexpected function definition header: %', v_signature;
    END IF;
    v_definition := format('CREATE OR REPLACE FUNCTION %I.%I(', 'public', v_name)
      || substr(v_definition, length(v_header) + 1);
    v_actual := encode(sha256(convert_to(v_definition || ':' || coalesce(v_acl, '')
      || ':' || v_owner::text, 'UTF8')), 'hex');
    SELECT function_hashes->>v_signature INTO v_expected
    FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton;
    IF v_actual IS NULL OR v_actual IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'function definition or permissions changed: %', v_signature;
    END IF;
  END LOOP;
END
$functions$;

-- Functions are locked and verified until commit.
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_cycle_begin_daily_v1(text,text);
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_complete_source_v1(uuid,text);
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_read_source_v1(uuid,integer,integer);
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb);
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_claim_source_v1(uuid);
ALTER TABLE public.forpromotional_atomic_daily_policy_backup SET SCHEMA pe_forpromotional_source_v1_archive;
ALTER TABLE public.forpromotional_atomic_source_claims SET SCHEMA pe_forpromotional_source_v1_archive;
ALTER TABLE public.forpromotional_atomic_source_snapshots SET SCHEMA pe_forpromotional_source_v1_archive;
ALTER TABLE public.forpromotional_atomic_source_snapshot_rows SET SCHEMA pe_forpromotional_source_v1_archive;

-- Recheck ACLs after the moves. Table and column catalog rows remain locked until commit.
DO $permissions$
DECLARE
  v_table text;
  v_actual text;
  v_expected text;
  v_tables text[] := ARRAY[
    'forpromotional_atomic_daily_policy_backup',
    'forpromotional_atomic_source_claims',
    'forpromotional_atomic_source_snapshots',
    'forpromotional_atomic_source_snapshot_rows'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    SELECT pe_forpromotional_source_v1_archive.pe_forpromotional_source_table_state_v1(
      to_regclass('pe_forpromotional_source_v1_archive.' || v_table))->>'permissions' INTO v_actual;
    SELECT table_hashes->v_table->>'permissions' INTO v_expected
    FROM pe_forpromotional_source_v1_archive.forpromotional_atomic_daily_policy_backup WHERE singleton;
    IF v_actual IS NULL OR v_expected IS NULL OR v_actual IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'table permissions changed during rollback: %', v_table;
    END IF;
  END LOOP;
END
$permissions$;
DROP FUNCTION pe_forpromotional_source_v1_archive.pe_forpromotional_source_table_state_v1(regclass);
COMMIT;
