-- SQL Editor review: execute the complete block once, after stopping Edge workers.
-- Payload is the exact UTF-8 Drizzle migration; history and DDL share one transaction.
DO $pe_editor_15$
DECLARE
  v_payload constant text := $pe_payload_15$-- 0015 — Compensating rollback for 0014. Run as one transaction.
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
$pe_payload_15$;
  v_before constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859","1797865200000"]]$pe_history$::jsonb;
  v_after constant jsonb := $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859","1797865200000"],["765b5ebd1ff41cd1bede57df3f73e71530d8688ffeda9e4a0c52b9665c3134fa","1797865260000"]]$pe_history$::jsonb;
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
  IF encode(sha256(convert_to(v_payload,'UTF8')),'hex') IS DISTINCT FROM '765b5ebd1ff41cd1bede57df3f73e71530d8688ffeda9e4a0c52b9665c3134fa' THEN
    RAISE EXCEPTION 'Migration payload SHA-256 mismatch';
  END IF;
  EXECUTE v_payload;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('765b5ebd1ff41cd1bede57df3f73e71530d8688ffeda9e4a0c52b9665c3134fa',1797865260000);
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
  RAISE NOTICE 'ForPromotional 0015: payload and Drizzle ledger verified';
END
$pe_editor_15$;
