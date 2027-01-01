-- CANDIDATO LOCAL. Requiere revisión y autorización específica antes de Cloud.
BEGIN;
-- CANDIDATO LOCAL. Crea una versión inactiva sin cambiar las existentes.
-- No ejecutar en Cloud sin una autorización específica y revisión de despliegue.

DO $candidate$
DECLARE
  base_id constant uuid := '2438f920-0bab-4b63-92d3-7e8f5846bd7c';
  draft_id constant uuid := '6dfe8a90-ae52-4b9f-8ed1-6db22029de23';
  candidate_id constant uuid := '9e428b46-7bf9-4c2c-8260-272ffdcb70e6';
  candidate_version constant text := '2026-01-d010-candidate';
BEGIN
  IF (SELECT count(*) FROM public.pricing_rule_sets WHERE is_active) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.pricing_rule_sets
                    WHERE id=base_id AND version='2026-01' AND is_active) THEN
    RAISE EXCEPTION 'D010: conjunto base activo distinto del reportado';
  END IF;
  IF (SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM public.catalog_price_v2_releases r
       JOIN public.catalog_price_cache_v2_generations g ON g.id=r.generation_id
       WHERE r.is_current AND r.id='4fdf6140-20fe-4aa8-add9-02ec20ecedd7'
         AND g.id='6f0f7b21-0b21-4f8d-9a27-3e1f6d5c8b40' AND g.rule_set_id=draft_id
     ) THEN
    RAISE EXCEPTION 'D010: release vigente distinto del reportado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pricing_rule_sets WHERE version=candidate_version OR id=candidate_id) THEN
    RAISE EXCEPTION 'D010: la versión candidata ya existe, revisar antes de continuar';
  END IF;
  IF (SELECT count(*) FROM public.purchase_levels WHERE rule_set_id=base_id) <> 6
     OR (SELECT count(*) FROM public.purchase_levels p
         JOIN (VALUES (1,1500),(2,3500),(3,6000),(4,15000),(5,25000),(6,55000)) e(n,amount)
           ON p.level_number=e.n AND p.threshold_amount_mxn=e.amount
         WHERE p.rule_set_id=base_id) <> 6 THEN
    RAISE EXCEPTION 'D010: umbrales de base inesperados';
  END IF;
  IF (SELECT count(*) FROM public.margin_tiers WHERE rule_set_id=base_id AND applies_to='product') <> 12
     OR (SELECT count(*) FROM public.margin_tiers m
         JOIN (VALUES (1,1.75::numeric,1.85::numeric),(2,1.55,1.55),(3,1.32,1.32),
                      (4,1.27,1.27),(5,1.23,1.23),(6,1.20,1.20)) e(n,general,g4)
           ON m.level_number=e.n
          AND ((m.provider_code IS NULL AND m.multiplier=e.general)
            OR (m.provider_code='g4_mx' AND m.multiplier=e.g4))
         WHERE m.rule_set_id=base_id AND m.applies_to='product') <> 12 THEN
    RAISE EXCEPTION 'D010: multiplicadores de base inesperados';
  END IF;
  IF (SELECT count(*) FROM public.provider_pricing_rules WHERE rule_set_id=base_id) <> 3
     OR (SELECT count(*) FROM public.provider_pricing_rules
         WHERE rule_set_id=base_id AND
           ((provider_code='cdo_mx' AND cost_factor=1.0000)
            OR (provider_code='forpromotional' AND cost_factor=1.0300)
            OR (provider_code='g4_mx' AND cost_factor=1.0000 AND provider_tier_number=5))) <> 3 THEN
    RAISE EXCEPTION 'D010: reglas de proveedor de base inesperadas';
  END IF;

  INSERT INTO public.pricing_rule_sets (id,name,version,description,is_active,active_from,active_until)
  SELECT candidate_id,name || ' D-010 candidato',candidate_version,
         'Candidato D-010. CDO 1.03. G4 conservado pendiente de ratificación.',
         false,active_from,active_until
  FROM public.pricing_rule_sets WHERE id=base_id;

  INSERT INTO public.purchase_levels (rule_set_id,level_number,threshold_amount_mxn)
  SELECT candidate_id,level_number,threshold_amount_mxn FROM public.purchase_levels WHERE rule_set_id=base_id;

  INSERT INTO public.margin_tiers (rule_set_id,level_number,multiplier,applies_to,provider_code,notes)
  SELECT candidate_id,level_number,multiplier,applies_to,provider_code,notes
  FROM public.margin_tiers WHERE rule_set_id=base_id;

  INSERT INTO public.provider_pricing_rules
    (rule_set_id,provider_code,base_cost_strategy,cost_factor,provider_tier_number,
     fallback_strategy,requires_manual_review_on_fallback,notes)
  SELECT candidate_id,provider_code,base_cost_strategy,
         CASE WHEN provider_code='cdo_mx' THEN 1.0300 ELSE cost_factor END,
         provider_tier_number,fallback_strategy,requires_manual_review_on_fallback,
         CASE WHEN provider_code='cdo_mx' THEN 'Precio Personal × 1.03 antes de Pricing V2' ELSE notes END
  FROM public.provider_pricing_rules WHERE rule_set_id=base_id;

  IF (SELECT count(*) FROM public.provider_pricing_rules
      WHERE rule_set_id=candidate_id AND provider_code='cdo_mx' AND cost_factor=1.0300) <> 1 THEN
    RAISE EXCEPTION 'D010: no se creó la regla CDO esperada';
  END IF;
END;
$candidate$;

-- CANDIDATO LOCAL. Reemplaza el motor compartido solo tras autorización específica.
-- La ruta previa se conserva para los conjuntos existentes.
DO $guard$
DECLARE
  installed_md5 text;
BEGIN
  SELECT md5(p.prosrc) INTO installed_md5 FROM pg_proc p
  WHERE p.oid=to_regprocedure('public.calculate_product_price_v2(uuid,integer,uuid)')
    AND p.prokind='f' AND p.prosecdef AND p.provolatile='s'
    AND p.proconfig @> ARRAY['search_path=public, pg_temp']::text[]
    AND NOT has_function_privilege(to_regrole('anon'),p.oid,'EXECUTE')
    AND NOT has_function_privilege(to_regrole('authenticated'),p.oid,'EXECUTE')
    AND has_function_privilege(to_regrole('service_role'),p.oid,'EXECUTE')
    AND NOT EXISTS (
      SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE'
    );
  IF installed_md5 IS DISTINCT FROM '56a9e4e66af60c8c089f5e0e4297962f' THEN
    RAISE EXCEPTION 'D010: motor instalado distinto del verificado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pricing_rule_sets
      WHERE id='9e428b46-7bf9-4c2c-8260-272ffdcb70e6'
        AND version='2026-01-d010-candidate' AND NOT is_active) THEN
    RAISE EXCEPTION 'D010: versión candidata ausente o modificada';
  END IF;
  IF (SELECT count(*) FROM public.catalog_price_v2_releases WHERE is_current)<>1
     OR NOT EXISTS (
       SELECT 1 FROM public.catalog_price_v2_releases r
       JOIN public.catalog_price_cache_v2_generations g ON g.id=r.generation_id
       WHERE r.is_current AND r.id='4fdf6140-20fe-4aa8-add9-02ec20ecedd7'
         AND g.id='6f0f7b21-0b21-4f8d-9a27-3e1f6d5c8b40'
         AND g.rule_set_id='6dfe8a90-ae52-4b9f-8ed1-6db22029de23'
     ) THEN
    RAISE EXCEPTION 'D010: release vigente distinto del verificado';
  END IF;
END;
$guard$;
-- Conserva ACL y propietario existentes. No publica ni cambia el release.
CREATE OR REPLACE FUNCTION public.calculate_product_price_v2(
  p_producto_b2b_id uuid, p_quantity integer, p_rule_set_id uuid
) RETURNS TABLE(
  status text, warning_code text, requested_quantity integer, is_valid_quantity boolean,
  minimum_quantity integer, lower_valid_quantity integer, upper_valid_quantity integer,
  unit_price_mxn numeric, subtotal_mxn numeric, currency text, tax_included boolean,
  applied_level integer, applied_multiplier numeric, applied_unit_cost numeric,
  adjusted_unit_cost numeric, applied_cost_factor numeric, applied_provider_code text,
  source_oferta_id uuid, suggested jsonb
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_oferta_id uuid; v_provider_code text; v_rule public.provider_pricing_rules;
  v_scale public.producto_precio_escalas; v_min_scale int; v_moq int; v_pack int := 1;
  v_pack_warning boolean := false; v_adjusted_cost numeric;
  v_chosen_level int; v_chosen_mult numeric; v_chosen_unit numeric; v_chosen_subtotal numeric;
  v_min_qty_valid int; v_suggested jsonb := '[]'::jsonb; v_monotonic boolean := true;
  v_g4_costs numeric[]; v_g4_fixed_cost numeric;
  v_cdo_costs numeric[]; v_cdo_fixed_cost numeric;
  v_effective_unit_cost numeric;
BEGIN

  -- D-010 se aplica solo a la versión candidata fijada.
  IF p_rule_set_id = '9e428b46-7bf9-4c2c-8260-272ffdcb70e6'::uuid THEN

DECLARE
  v_oferta_id uuid; v_provider_code text; v_rule public.provider_pricing_rules;
  v_scale public.producto_precio_escalas; v_min_scale int; v_moq int; v_pack int := 1;
  v_pack_warning boolean := false; v_adjusted_cost numeric;
  v_chosen_level int; v_chosen_mult numeric; v_chosen_unit numeric; v_chosen_subtotal numeric;
  v_min_qty_valid int; v_suggested jsonb := '[]'::jsonb; v_monotonic boolean := true;
  v_g4_costs numeric[]; v_g4_fixed_cost numeric;
  v_cdo_costs numeric[]; v_cdo_fixed_cost numeric;
  v_effective_unit_cost numeric;
BEGIN
  currency := 'MXN'; tax_included := false; requested_quantity := p_quantity;
  is_valid_quantity := false; suggested := '[]'::jsonb;

  IF p_producto_b2b_id IS NULL OR p_quantity IS NULL OR p_rule_set_id IS NULL THEN
    status := 'unavailable'; warning_code := 'invalid_input'; RETURN NEXT; RETURN;
  END IF;
  IF p_quantity <= 0 THEN
    status := 'unavailable'; warning_code := 'invalid_quantity'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pricing_rule_sets WHERE id = p_rule_set_id) THEN
    status := 'unavailable'; warning_code := 'rule_set_not_found'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.productos_b2b WHERE id = p_producto_b2b_id) THEN
    status := 'request_quote'; warning_code := 'product_not_found'; RETURN NEXT; RETURN;
  END IF;

  SELECT m.oferta_id, m.provider_code INTO v_oferta_id, v_provider_code
  FROM public.producto_b2b_oferta_map m
  WHERE m.producto_b2b_id = p_producto_b2b_id
  ORDER BY (m.is_primary)::int DESC, m.match_score DESC NULLS LAST, m.created_at ASC
  LIMIT 1;

  IF v_oferta_id IS NULL THEN
    status := 'request_quote'; warning_code := 'no_offer'; RETURN NEXT; RETURN;
  END IF;
  applied_provider_code := v_provider_code; source_oferta_id := v_oferta_id;

  SELECT * INTO v_rule FROM public.provider_pricing_rules
  WHERE rule_set_id = p_rule_set_id AND provider_code = v_provider_code;
  IF v_rule.id IS NULL THEN
    status := 'request_quote'; warning_code := 'no_provider_rule'; RETURN NEXT; RETURN;
  END IF;
  applied_cost_factor := v_rule.cost_factor;

  -- G4: conservar costo base fijo desde min_qty = 250.
  IF v_provider_code = 'g4_mx' THEN
    SELECT array_agg(DISTINCT unit_cost)
      INTO v_g4_costs
    FROM public.producto_precio_escalas
    WHERE oferta_id = v_oferta_id AND min_qty = 250 AND unit_cost > 0;

    IF v_g4_costs IS NULL OR array_length(v_g4_costs, 1) = 0 THEN
      status := 'request_quote'; warning_code := 'no_g4_250_scale';
      RETURN NEXT; RETURN;
    ELSIF array_length(v_g4_costs, 1) > 1 THEN
      status := 'manual_review'; warning_code := 'multiple_g4_250_costs';
      RETURN NEXT; RETURN;
    END IF;
    v_g4_fixed_cost := v_g4_costs[1];
  END IF;

  -- CDO: conservar Precio Personal sin fallback a list_price.
  IF v_provider_code = 'cdo_mx' THEN
    SELECT array_agg(DISTINCT unit_cost)
      INTO v_cdo_costs
    FROM public.producto_precio_escalas
    WHERE oferta_id = v_oferta_id
      AND unit_cost > 0
      AND source_field IN ('variant.net_price', 'cdo.precio_personal_api');

    IF v_cdo_costs IS NULL OR array_length(v_cdo_costs, 1) = 0 THEN
      status := 'request_quote'; warning_code := 'no_cdo_personal_price';
      RETURN NEXT; RETURN;
    ELSIF array_length(v_cdo_costs, 1) > 1 THEN
      status := 'manual_review'; warning_code := 'multiple_cdo_personal_prices';
      RETURN NEXT; RETURN;
    END IF;
    v_cdo_fixed_cost := v_cdo_costs[1];
  END IF;

  SELECT min(min_qty) INTO v_min_scale FROM public.producto_precio_escalas
  WHERE oferta_id = v_oferta_id AND unit_cost > 0;
  IF v_min_scale IS NULL THEN
    status := 'request_quote'; warning_code := 'no_scales'; RETURN NEXT; RETURN;
  END IF;
  v_moq := v_min_scale; minimum_quantity := v_moq;

  DECLARE
    l record; s record; unit_c numeric; unit_p numeric; raw_q numeric; adj_q int;
    purchase_subtotal numeric; subt numeric; best_q int; sug_arr jsonb := '[]'::jsonb;
    scale_used public.producto_precio_escalas; prev_up numeric; cur_up numeric; i int;
  BEGIN
    -- Sugerencias: la cantidad mínima comercial se calcula contra el monto
    -- de compra, antes de aplicar el multiplicador comercial.
    FOR l IN
      SELECT pl.level_number, pl.threshold_amount_mxn,
        coalesce(
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code=v_provider_code),
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code IS NULL)
        ) AS mult
      FROM public.purchase_levels pl WHERE pl.rule_set_id=p_rule_set_id
      ORDER BY pl.level_number ASC
    LOOP
      IF l.mult IS NULL THEN CONTINUE; END IF;
      best_q := NULL;
      FOR s IN SELECT * FROM public.producto_precio_escalas
        WHERE oferta_id=v_oferta_id AND unit_cost>0 ORDER BY min_qty ASC
      LOOP
        unit_c := round(coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, s.unit_cost) * v_rule.cost_factor, 4);
        unit_p := round(unit_c * l.mult, 2);
        IF unit_c <= 0 OR unit_p <= 0 THEN CONTINUE; END IF;
        raw_q := ceil(l.threshold_amount_mxn / unit_c);
        adj_q := greatest(raw_q::int, s.min_qty, v_moq);
        IF s.max_qty IS NOT NULL AND adj_q > s.max_qty THEN CONTINUE; END IF;
        purchase_subtotal := round(unit_c * adj_q, 4);
        IF purchase_subtotal < l.threshold_amount_mxn THEN CONTINUE; END IF;
        IF best_q IS NULL OR adj_q < best_q THEN best_q := adj_q; END IF;
      END LOOP;
      IF best_q IS NOT NULL THEN
        SELECT * INTO scale_used FROM public.producto_precio_escalas
        WHERE oferta_id=v_oferta_id AND unit_cost>0 AND min_qty<=best_q
          AND (max_qty IS NULL OR max_qty>=best_q)
        ORDER BY min_qty DESC LIMIT 1;
        unit_c := round(coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, scale_used.unit_cost) * v_rule.cost_factor, 4);
        unit_p := round(unit_c * l.mult, 2);
        subt := round(unit_p * best_q, 2);
        sug_arr := sug_arr || jsonb_build_object(
          'quantity',best_q,'unit_price_mxn',unit_p,'subtotal_mxn',subt,
          'currency','MXN','tax_included',false,'price_status','valid');
      END IF;
    END LOOP;

    sug_arr := coalesce((
      SELECT jsonb_agg(x ORDER BY (x->>'quantity')::int)
      FROM (SELECT DISTINCT ON ((v->>'quantity')::int) v AS x
            FROM jsonb_array_elements(sug_arr) v
            ORDER BY (v->>'quantity')::int, (v->>'unit_price_mxn')::numeric ASC) t
    ), '[]'::jsonb);

    prev_up := NULL;
    FOR i IN 0 .. jsonb_array_length(sug_arr)-1 LOOP
      cur_up := (sug_arr->i->>'unit_price_mxn')::numeric;
      IF prev_up IS NOT NULL AND cur_up > prev_up THEN v_monotonic := false; EXIT; END IF;
      prev_up := cur_up;
    END LOOP;
    v_suggested := sug_arr;
  END;

  IF NOT v_monotonic THEN
    status := 'manual_review'; warning_code := 'non_monotonic_scales';
    suggested := '[]'::jsonb; RETURN NEXT; RETURN;
  END IF;

  suggested := v_suggested;
  IF jsonb_array_length(v_suggested) > 0 THEN
    v_min_qty_valid := (v_suggested->0->>'quantity')::int;
  ELSE
    v_min_qty_valid := v_moq;
  END IF;
  minimum_quantity := v_min_qty_valid;

  SELECT * INTO v_scale FROM public.producto_precio_escalas
  WHERE oferta_id=v_oferta_id AND unit_cost>0
    AND min_qty<=p_quantity AND (max_qty IS NULL OR max_qty>=p_quantity)
  ORDER BY min_qty DESC LIMIT 1;

  IF v_scale.id IS NULL THEN
    status := 'below_minimum';
    warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
    RETURN NEXT; RETURN;
  END IF;

  v_effective_unit_cost := coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, v_scale.unit_cost);
  v_adjusted_cost := round(v_effective_unit_cost * v_rule.cost_factor, 4);
  applied_unit_cost := v_effective_unit_cost; adjusted_unit_cost := v_adjusted_cost;

  DECLARE l record; up numeric; sub numeric; purchase_sub numeric;
  BEGIN
    -- La escala comercial depende exclusivamente del monto de compra base.
    purchase_sub := round(v_adjusted_cost * p_quantity, 4);
    FOR l IN
      SELECT pl.level_number, pl.threshold_amount_mxn,
        coalesce(
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code=v_provider_code),
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code IS NULL)
        ) AS mult
      FROM public.purchase_levels pl WHERE pl.rule_set_id=p_rule_set_id
      ORDER BY pl.level_number DESC
    LOOP
      IF l.mult IS NULL THEN CONTINUE; END IF;
      IF purchase_sub >= l.threshold_amount_mxn THEN
        up := round(v_adjusted_cost * l.mult, 2);
        sub := round(up * p_quantity, 2);
        v_chosen_level := l.level_number; v_chosen_mult := l.mult;
        v_chosen_unit := up; v_chosen_subtotal := sub; EXIT;
      END IF;
    END LOOP;
  END;

  IF v_chosen_level IS NULL THEN
    status := 'below_minimum';
    warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
    RETURN NEXT; RETURN;
  END IF;

  status := 'valid';
  warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
  is_valid_quantity := true;
  lower_valid_quantity := v_min_qty_valid; upper_valid_quantity := v_scale.max_qty;
  unit_price_mxn := v_chosen_unit; subtotal_mxn := v_chosen_subtotal;
  applied_level := v_chosen_level; applied_multiplier := v_chosen_mult;
  RETURN NEXT;
END;

    RETURN;
  END IF;
  currency := 'MXN'; tax_included := false; requested_quantity := p_quantity;
  is_valid_quantity := false; suggested := '[]'::jsonb;

  IF p_producto_b2b_id IS NULL OR p_quantity IS NULL OR p_rule_set_id IS NULL THEN
    status := 'unavailable'; warning_code := 'invalid_input'; RETURN NEXT; RETURN;
  END IF;
  IF p_quantity <= 0 THEN
    status := 'unavailable'; warning_code := 'invalid_quantity'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pricing_rule_sets WHERE id = p_rule_set_id) THEN
    status := 'unavailable'; warning_code := 'rule_set_not_found'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.productos_b2b WHERE id = p_producto_b2b_id) THEN
    status := 'request_quote'; warning_code := 'product_not_found'; RETURN NEXT; RETURN;
  END IF;

  SELECT m.oferta_id, m.provider_code INTO v_oferta_id, v_provider_code
  FROM public.producto_b2b_oferta_map m
  WHERE m.producto_b2b_id = p_producto_b2b_id
  ORDER BY (m.is_primary)::int DESC, m.match_score DESC NULLS LAST, m.created_at ASC
  LIMIT 1;

  IF v_oferta_id IS NULL THEN
    status := 'request_quote'; warning_code := 'no_offer'; RETURN NEXT; RETURN;
  END IF;
  applied_provider_code := v_provider_code; source_oferta_id := v_oferta_id;

  SELECT * INTO v_rule FROM public.provider_pricing_rules
  WHERE rule_set_id = p_rule_set_id AND provider_code = v_provider_code;
  IF v_rule.id IS NULL THEN
    status := 'request_quote'; warning_code := 'no_provider_rule'; RETURN NEXT; RETURN;
  END IF;
  applied_cost_factor := v_rule.cost_factor;

  -- =====================================================================
  -- G4: costo base fijo desde min_qty = 250 conectada.
  -- =====================================================================
  IF v_provider_code = 'g4_mx' THEN
    SELECT array_agg(DISTINCT unit_cost)
      INTO v_g4_costs
    FROM public.producto_precio_escalas
    WHERE oferta_id = v_oferta_id AND min_qty = 250 AND unit_cost > 0;

    IF v_g4_costs IS NULL OR array_length(v_g4_costs, 1) = 0 THEN
      status := 'request_quote'; warning_code := 'no_g4_250_scale';
      RETURN NEXT; RETURN;
    ELSIF array_length(v_g4_costs, 1) > 1 THEN
      status := 'manual_review'; warning_code := 'multiple_g4_250_costs';
      RETURN NEXT; RETURN;
    END IF;
    v_g4_fixed_cost := v_g4_costs[1];
  END IF;

  -- =====================================================================
  -- CDO: costo base fijo = Precio Personal conectado (variant.net_price
  --      o cdo.precio_personal_api). Sin fallback a list_price. Costo
  --      independiente de la cantidad solicitada.
  -- =====================================================================
  IF v_provider_code = 'cdo_mx' THEN
    SELECT array_agg(DISTINCT unit_cost)
      INTO v_cdo_costs
    FROM public.producto_precio_escalas
    WHERE oferta_id = v_oferta_id
      AND unit_cost > 0
      AND source_field IN ('variant.net_price', 'cdo.precio_personal_api');

    IF v_cdo_costs IS NULL OR array_length(v_cdo_costs, 1) = 0 THEN
      status := 'request_quote'; warning_code := 'no_cdo_personal_price';
      RETURN NEXT; RETURN;
    ELSIF array_length(v_cdo_costs, 1) > 1 THEN
      status := 'manual_review'; warning_code := 'multiple_cdo_personal_prices';
      RETURN NEXT; RETURN;
    END IF;
    v_cdo_fixed_cost := v_cdo_costs[1];
  END IF;

  SELECT min(min_qty) INTO v_min_scale FROM public.producto_precio_escalas
  WHERE oferta_id = v_oferta_id AND unit_cost > 0;
  IF v_min_scale IS NULL THEN
    status := 'request_quote'; warning_code := 'no_scales'; RETURN NEXT; RETURN;
  END IF;
  v_moq := v_min_scale; minimum_quantity := v_moq;

  DECLARE
    l record; s record; unit_c numeric; unit_p numeric; raw_q numeric; adj_q int;
    subt numeric; best_q int; sug_arr jsonb := '[]'::jsonb;
    scale_used public.producto_precio_escalas; prev_up numeric; cur_up numeric; i int;
  BEGIN
    FOR l IN
      SELECT pl.level_number, pl.threshold_amount_mxn,
        coalesce(
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code=v_provider_code),
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code IS NULL)
        ) AS mult
      FROM public.purchase_levels pl WHERE pl.rule_set_id=p_rule_set_id
      ORDER BY pl.level_number ASC
    LOOP
      IF l.mult IS NULL THEN CONTINUE; END IF;
      best_q := NULL;
      FOR s IN SELECT * FROM public.producto_precio_escalas
        WHERE oferta_id=v_oferta_id AND unit_cost>0 ORDER BY min_qty ASC
      LOOP
        unit_c := round(coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, s.unit_cost) * v_rule.cost_factor, 4);
        unit_p := round(unit_c * l.mult, 2);
        IF unit_p <= 0 THEN CONTINUE; END IF;
        raw_q := ceil(l.threshold_amount_mxn / unit_p);
        adj_q := greatest(raw_q::int, s.min_qty, v_moq);
        IF s.max_qty IS NOT NULL AND adj_q > s.max_qty THEN CONTINUE; END IF;
        subt := round(unit_p * adj_q, 2);
        IF subt < l.threshold_amount_mxn THEN CONTINUE; END IF;
        IF best_q IS NULL OR adj_q < best_q THEN best_q := adj_q; END IF;
      END LOOP;
      IF best_q IS NOT NULL THEN
        SELECT * INTO scale_used FROM public.producto_precio_escalas
        WHERE oferta_id=v_oferta_id AND unit_cost>0 AND min_qty<=best_q
          AND (max_qty IS NULL OR max_qty>=best_q)
        ORDER BY min_qty DESC LIMIT 1;
        unit_c := round(coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, scale_used.unit_cost) * v_rule.cost_factor, 4);
        unit_p := round(unit_c * l.mult, 2);
        subt := round(unit_p * best_q, 2);
        sug_arr := sug_arr || jsonb_build_object(
          'quantity',best_q,'unit_price_mxn',unit_p,'subtotal_mxn',subt,
          'currency','MXN','tax_included',false,'price_status','valid');
      END IF;
    END LOOP;

    sug_arr := coalesce((
      SELECT jsonb_agg(x ORDER BY (x->>'quantity')::int)
      FROM (SELECT DISTINCT ON ((v->>'quantity')::int) v AS x
            FROM jsonb_array_elements(sug_arr) v
            ORDER BY (v->>'quantity')::int, (v->>'unit_price_mxn')::numeric ASC) t
    ), '[]'::jsonb);

    prev_up := NULL;
    FOR i IN 0 .. jsonb_array_length(sug_arr)-1 LOOP
      cur_up := (sug_arr->i->>'unit_price_mxn')::numeric;
      IF prev_up IS NOT NULL AND cur_up > prev_up THEN v_monotonic := false; EXIT; END IF;
      prev_up := cur_up;
    END LOOP;
    v_suggested := sug_arr;
  END;

  IF NOT v_monotonic THEN
    status := 'manual_review'; warning_code := 'non_monotonic_scales';
    suggested := '[]'::jsonb; RETURN NEXT; RETURN;
  END IF;

  suggested := v_suggested;
  IF jsonb_array_length(v_suggested) > 0 THEN
    v_min_qty_valid := (v_suggested->0->>'quantity')::int;
  ELSE
    v_min_qty_valid := v_moq;
  END IF;
  minimum_quantity := v_min_qty_valid;

  SELECT * INTO v_scale FROM public.producto_precio_escalas
  WHERE oferta_id=v_oferta_id AND unit_cost>0
    AND min_qty<=p_quantity AND (max_qty IS NULL OR max_qty>=p_quantity)
  ORDER BY min_qty DESC LIMIT 1;

  IF v_scale.id IS NULL THEN
    status := 'below_minimum';
    warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
    RETURN NEXT; RETURN;
  END IF;

  v_effective_unit_cost := coalesce(v_g4_fixed_cost, v_cdo_fixed_cost, v_scale.unit_cost);
  v_adjusted_cost := round(v_effective_unit_cost * v_rule.cost_factor, 4);
  applied_unit_cost := v_effective_unit_cost; adjusted_unit_cost := v_adjusted_cost;

  DECLARE l record; up numeric; sub numeric;
  BEGIN
    FOR l IN
      SELECT pl.level_number, pl.threshold_amount_mxn,
        coalesce(
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code=v_provider_code),
          (SELECT mt.multiplier FROM public.margin_tiers mt
           WHERE mt.rule_set_id=pl.rule_set_id AND mt.level_number=pl.level_number
             AND mt.applies_to='product' AND mt.provider_code IS NULL)
        ) AS mult
      FROM public.purchase_levels pl WHERE pl.rule_set_id=p_rule_set_id
      ORDER BY pl.level_number DESC
    LOOP
      IF l.mult IS NULL THEN CONTINUE; END IF;
      up := round(v_adjusted_cost * l.mult, 2);
      sub := round(up * p_quantity, 2);
      IF sub >= l.threshold_amount_mxn THEN
        v_chosen_level := l.level_number; v_chosen_mult := l.mult;
        v_chosen_unit := up; v_chosen_subtotal := sub; EXIT;
      END IF;
    END LOOP;
  END;

  IF v_chosen_level IS NULL THEN
    status := 'below_minimum';
    warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
    RETURN NEXT; RETURN;
  END IF;

  status := 'valid';
  warning_code := CASE WHEN v_pack_warning THEN 'pack_multiple_not_configured' ELSE NULL END;
  is_valid_quantity := true;
  lower_valid_quantity := v_min_qty_valid; upper_valid_quantity := v_scale.max_qty;
  unit_price_mxn := v_chosen_unit; subtotal_mxn := v_chosen_subtotal;
  applied_level := v_chosen_level; applied_multiplier := v_chosen_mult;
  RETURN NEXT;
END;
$function$;

COMMIT;
