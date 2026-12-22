-- Read-only reconciliation of the recognized 0012, 0013 and 0014 states.
DO $pe_reconcile$
DECLARE
  v_history jsonb;
  v_expected_src text;
  v_state text;
  v_actual_src text;
  v_actual_def text;
  v_saved text;
  v_path text := pg_catalog.current_setting('search_path');
  v_rls text := pg_catalog.current_setting('row_security');
BEGIN
  PERFORM pg_catalog.set_config('search_path','pg_catalog, public, pg_temp',true);
  PERFORM pg_catalog.set_config('row_security','off',true);
  IF pg_catalog.to_regclass('drizzle.__drizzle_migrations') IS NULL
     OR pg_catalog.to_regclass('public.forpromotional_atomic_daily_policy_backup') IS NULL
     OR pg_catalog.to_regprocedure('public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Required ledger or ForPromotional objects are missing';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_array(m.hash,m.created_at::text)
    ORDER BY m.created_at NULLS FIRST,m.hash),'[]'::jsonb) INTO v_history
  FROM (SELECT hash,created_at FROM drizzle.__drizzle_migrations
        ORDER BY created_at NULLS FIRST,hash LIMIT 16) AS m;
  IF v_history = $history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"]]$history$::jsonb THEN
    v_state := '0012'; v_expected_src := 'de78f3259b4cbe121b3b3d93d5f6d7a0f08a6dbe7aff380aa74a40508ee58ac9';
  ELSIF v_history = $history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"]]$history$::jsonb THEN
    v_state := '0013'; v_expected_src := '0aca80866b2333fd9232f790498666b1983ef637ed563bd8eb6dce79db2dbe00';
  ELSIF v_history = $history$[["3515619be791244e92da42e17b6adb3b5487849865bc75a60c8b8501e00f6188","1791601008390"],["1551071fe8819014f4af49862ab13833871c3f8fe7e01a585bdd46cf80047322","1791668738762"],["31ac5bd01a1efd2ed5535ecc825d1c0d96fc7eff8f6ffceaaf1280b346006bc2","1791670995961"],["c8ccb005ca2c2db3a90794309af1da73a38d05e2918cc719b9ef39bd00c24cbc","1791677698977"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791679687000"],["51a2c66b975f0997226d6708f1f31893bfd3f93186d23e632630d990e9881192","1791682194484"],["555ff16a7cabf6cfd629767beef99668ab9feca7a6322eb58ce8213882796270","1791682590840"],["22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca","1791774395037"],["94c07a9424b57d2eb92912ae6eed5ffd554ddc50169bf69616f2e0c17e5ae7d4","1792033525477"],["7f8426fef54390406655da8ab716bd33c6e8258b923e75c0cbcdc8babff48291","1792104380869"],["1058dfae95ea3b0d419834af9ce01d24bd52001401414951a8c406663ac89eb1","1792121391348"],["f53bb8dd2228cb30bd49f95d4adadd3eca914ef3d9255ab941f23445b7696536","1797527875884"],["58910d626b8a540f1d381fe5188be72c71b13ff1780af17edeeba0ba297c49a0","1797528320740"],["56a1b0d074bd2242a0b7ba95629856ac57a357f8a83a130543449e8e37698e0e","1797573600000"],["eee5562d10d3b826630545f269961ab0d1e37d68cdfd1463ae7e4147b6008c30","1797573660000"]]$history$::jsonb THEN
    v_state := '0014'; v_expected_src := 'de78f3259b4cbe121b3b3d93d5f6d7a0f08a6dbe7aff380aa74a40508ee58ac9';
  ELSE
    RAISE EXCEPTION 'Unrecognized Drizzle history; stop and reconcile manually';
  END IF;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
    encode(sha256(convert_to(pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text,'UTF8')),'hex')
    INTO v_actual_src,v_actual_def FROM pg_proc p
    WHERE p.oid=to_regprocedure('public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)');
  SELECT function_hashes->>'public.pe_forpromotional_capture_source_v1(uuid,uuid,text,jsonb,jsonb)'
    INTO STRICT v_saved FROM public.forpromotional_atomic_daily_policy_backup WHERE singleton;
  IF v_actual_src IS DISTINCT FROM v_expected_src OR v_actual_def IS DISTINCT FROM v_saved THEN
    RAISE EXCEPTION 'Drizzle history and capture definition or permissions disagree';
  END IF;
  PERFORM pg_catalog.set_config('row_security',v_rls,true);
  PERFORM pg_catalog.set_config('search_path',v_path,true);
  RAISE NOTICE 'ForPromotional history and capture agree at %', v_state;
END
$pe_reconcile$;
