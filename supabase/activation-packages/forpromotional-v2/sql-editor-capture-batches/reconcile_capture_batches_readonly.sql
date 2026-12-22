-- Read-only. The result grid shows PASS or STOP and each checked condition.
WITH ledger AS (
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) AS history,
    count(*) AS history_rows_observed
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 17) m
), objects AS (
  SELECT to_regprocedure('public.pe_forpromotional_capture_begin_v2(uuid,uuid,text,integer,jsonb)')::oid AS capture_begin,
    to_regprocedure('public.pe_forpromotional_capture_batch_v2(uuid,uuid,text,integer,jsonb)')::oid AS capture_batch,
    to_regprocedure('public.pe_forpromotional_capture_finalize_v2(uuid,uuid,text)')::oid AS capture_finalize,
    to_regprocedure('public.pe_forpromotional_abort_candidate_v2(uuid,uuid,jsonb,text)')::oid AS abort_candidate,
    to_regprocedure('public.pe_forpromotional_recover_cycle_v2(uuid,uuid,text,boolean,text)')::oid AS recover_cycle,
    to_regclass('public.forpromotional_atomic_capture_v2_sessions') IS NOT NULL AS sessions,
    to_regclass('public.forpromotional_atomic_capture_v2_rows') IS NOT NULL AS rows,
    to_regnamespace('pe_forpromotional_capture_v2_archive') IS NOT NULL AS archive,
    to_regclass('pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_sessions') IS NOT NULL AS archived_sessions,
    to_regclass('pe_forpromotional_capture_v2_archive.forpromotional_atomic_capture_v2_rows') IS NOT NULL AS archived_rows
), checks AS (
  SELECT l.*,o.*,
    row_security_active('drizzle.__drizzle_migrations'::regclass) AS ledger_rls_active,
    coalesce(has_function_privilege('service_role',o.abort_candidate,'EXECUTE'),false) AS abort_service_execute,
    (o.recover_cycle IS NOT NULL AND NOT coalesce(has_function_privilege('service_role',o.recover_cycle,'EXECUTE'),true)
      AND NOT coalesce(has_function_privilege('anon',o.recover_cycle,'EXECUTE'),true)
      AND NOT coalesce(has_function_privilege('authenticated',o.recover_cycle,'EXECUTE'),true)
      AND NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL
        aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE p.oid=o.recover_cycle AND a.grantee<>p.proowner)) AS recovery_owner_only
  FROM ledger l CROSS JOIN objects o
), stage AS (
  SELECT c.*, CASE WHEN history = $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"]]$pe_history$::jsonb THEN '0013'
    WHEN history = $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859","1797865200000"]]$pe_history$::jsonb THEN '0014'
    WHEN history = $pe_history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["049ffe031dc1fad4f03dbe91064250f4880d7d95092a3ec8fb5f86800792b859","1797865200000"],["765b5ebd1ff41cd1bede57df3f73e71530d8688ffeda9e4a0c52b9665c3134fa","1797865260000"]]$pe_history$::jsonb THEN '0015' ELSE 'UNKNOWN' END AS expected_stage
  FROM checks c
), verdict AS (
  SELECT s.*, CASE
    WHEN ledger_rls_active THEN false
    WHEN expected_stage='0013' THEN capture_begin IS NULL AND capture_batch IS NULL AND capture_finalize IS NULL
      AND abort_candidate IS NULL AND recover_cycle IS NULL AND NOT sessions AND NOT rows AND NOT archive
    WHEN expected_stage='0014' THEN capture_begin IS NOT NULL AND capture_batch IS NOT NULL AND capture_finalize IS NOT NULL
      AND abort_candidate IS NOT NULL AND recover_cycle IS NOT NULL AND abort_service_execute
      AND recovery_owner_only AND sessions AND rows AND NOT archive
    WHEN expected_stage='0015' THEN capture_begin IS NULL AND capture_batch IS NULL AND capture_finalize IS NULL
      AND abort_candidate IS NULL AND recover_cycle IS NULL AND NOT sessions AND NOT rows
      AND archive AND archived_sessions AND archived_rows
    ELSE false END AS valid
  FROM stage s
)
SELECT CASE WHEN valid THEN 'PASS' ELSE 'STOP' END AS verdict,expected_stage,history_rows_observed,
  ledger_rls_active,capture_begin IS NOT NULL AS capture_begin_v2,
  capture_batch IS NOT NULL AS capture_batch_v2,capture_finalize IS NOT NULL AS capture_finalize_v2,
  abort_candidate IS NOT NULL AS abort_candidate_v2,abort_service_execute,
  recover_cycle IS NOT NULL AS recover_cycle_v2,recovery_owner_only,
  sessions,rows,archive,archived_sessions,archived_rows
FROM verdict;
