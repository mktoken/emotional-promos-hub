-- 0015 — Compensating rollback for 0014. Run as one transaction.
-- Register only when authorized, using the next available journal entry.
-- The older optional 0014 rollback of 0013 is a different migration path.
-- Preserve all capture sessions and unfinished raw evidence in a private archive.
DO $rollback$
DECLARE
  r record;
  f record;
  v_oid oid;
  v_owner oid;
  v_service oid := to_regrole('service_role');
  v_guard text;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('pe_forpromotional_atomic_cycle_v1',0)) THEN
    RAISE EXCEPTION 'ForPromotional cycle lock is held';
  END IF;
  LOCK TABLE public.forpromotional_atomic_candidates,public.forpromotional_atomic_cycle_runs,
    public.forpromotional_atomic_cycle_state,public.forpromotional_atomic_capture_v2_sessions,
    public.forpromotional_atomic_capture_v2_rows IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF NOT EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_state
                 WHERE provider_code='forpromotional' AND NOT automatic_enabled)
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_cycle_runs WHERE status='running')
     OR EXISTS (SELECT 1 FROM public.forpromotional_atomic_candidates WHERE status IN ('building','certified')) THEN
    RAISE EXCEPTION 'pause automatic cycle and close unfinished candidates before rollback';
  END IF;
  IF to_regnamespace('pe_forpromotional_capture_v2_archive') IS NOT NULL THEN
    RAISE EXCEPTION 'capture v2 archive already exists';
  END IF;
  SELECT relowner INTO v_owner FROM pg_class
    WHERE oid='public.forpromotional_atomic_capture_v2_sessions'::regclass;
  IF v_owner IS NULL OR v_owner<>current_user::regrole::oid
     OR (SELECT relowner FROM pg_class WHERE oid='public.forpromotional_atomic_capture_v2_rows'::regclass)
        IS DISTINCT FROM v_owner THEN RAISE EXCEPTION 'capture table owner changed'; END IF;
  IF EXISTS (SELECT 1 FROM pg_class c CROSS JOIN LATERAL
      aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
      WHERE c.oid IN ('public.forpromotional_atomic_capture_v2_sessions'::regclass,
                      'public.forpromotional_atomic_capture_v2_rows'::regclass)
        AND a.grantee<>c.relowner) THEN RAISE EXCEPTION 'capture table permissions changed'; END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)','60c2ad9174a9beee8625ccaab81286108be6415eea456ea18e55f4c9ec43449a',false),
    ('public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)','a6f72a98f54606a0aaf2c18461cb10794be12ec5fe1cfe7ac9799590491f48f1',true),
    ('public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)','51d02e2dd26be5f76e7926b8a5e45b9a10219fb4c003d0c344909e934823c512',true),
    ('public.pe_forpromotional_capture_batch_v2(uuid,uuid,text,integer,jsonb)','12358e400ede8dde6914a3a5888fc02f2fdebb0205bc78621cbf1e55d7ccb5d6',true),
    ('public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text)','eca0e3996da5e44bb6950ccc8d5c8a547f1aab0088540d282355781cdac47f22',true)
  ) AS expected(signature,source_hash,service_allowed) LOOP
    v_oid:=to_regprocedure(r.signature);
    IF v_oid IS NULL THEN RAISE EXCEPTION 'capture function missing: %',r.signature; END IF;
    v_guard:='pe_capture_v2_guard_'||v_oid::text;
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I',v_oid::regprocedure,v_guard);
    SELECT p.*,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') AS source_hash INTO f
      FROM pg_proc p WHERE p.oid=v_oid;
    IF f.source_hash IS DISTINCT FROM r.source_hash OR f.proowner IS DISTINCT FROM v_owner
       OR NOT f.prosecdef OR f.provolatile<>'v'
       OR f.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public, pg_temp']::text[]
       OR EXISTS (SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a
            WHERE a.grantee<>f.proowner AND
              (NOT r.service_allowed OR a.grantee<>v_service OR a.privilege_type<>'EXECUTE' OR a.is_grantable))
       OR has_function_privilege(v_service,v_oid,'EXECUTE') IS DISTINCT FROM r.service_allowed THEN
      RAISE EXCEPTION 'capture function definition or permissions changed: %',r.signature;
    END IF;
    EXECUTE format('DROP FUNCTION %s RESTRICT',v_oid::regprocedure);
  END LOOP;
  CREATE SCHEMA pe_forpromotional_capture_v2_archive;
  REVOKE ALL ON SCHEMA pe_forpromotional_capture_v2_archive FROM PUBLIC,anon,authenticated,service_role;
  ALTER TABLE public.forpromotional_atomic_capture_v2_rows SET SCHEMA pe_forpromotional_capture_v2_archive;
  ALTER TABLE public.forpromotional_atomic_capture_v2_sessions SET SCHEMA pe_forpromotional_capture_v2_archive;
  REVOKE ALL ON pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_rows,
    pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_sessions
    FROM PUBLIC,anon,authenticated,service_role;
END
$rollback$;
