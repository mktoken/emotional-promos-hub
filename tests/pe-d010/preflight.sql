-- Solo lectura. Devuelve metadatos del motor y del release. No modifica datos.
WITH engine AS (
  SELECT p.* FROM pg_proc p
  WHERE p.oid=to_regprocedure('public.calculate_product_price_v2(uuid,integer,uuid)')
),
current_releases AS (
  SELECT r.id AS release_id,g.id AS generation_id,g.rule_set_id,s.version
  FROM public.catalog_price_v2_releases r
  JOIN public.catalog_price_cache_v2_generations g ON g.id=r.generation_id
  LEFT JOIN public.pricing_rule_sets s ON s.id=g.rule_set_id
  WHERE r.is_current
)
SELECT jsonb_build_object(
  'motor', (SELECT jsonb_build_object(
    'md5_cuerpo',md5(p.prosrc),'security_definer',p.prosecdef,'volatilidad',p.provolatile,
    'search_path_y_config',p.proconfig,'resultado',pg_get_function_result(p.oid),
    'anon_execute',has_function_privilege(to_regrole('anon'),p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege(to_regrole('authenticated'),p.oid,'EXECUTE'),
    'service_role_execute',has_function_privilege(to_regrole('service_role'),p.oid,'EXECUTE'),
    'public_execute',EXISTS (
      SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE'
    )
  ) FROM engine p),
  'releases_vigentes',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.release_id) FROM current_releases r),'[]'::jsonb),
  'versiones_candidatas_existentes',(SELECT count(*) FROM public.pricing_rule_sets WHERE version='2026-01-d010-candidate')
) AS diagnostico;
