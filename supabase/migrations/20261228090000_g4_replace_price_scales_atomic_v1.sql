-- Reemplaza únicamente las escalas de origen G4 de una oferta existente.
-- La llamada RPC completa se ejecuta en una transacción PostgreSQL.
BEGIN;

CREATE FUNCTION public.replace_g4_product_price_scales_v1(
  p_oferta_id uuid,
  p_proveedor_id uuid,
  p_escalas jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_item jsonb;
  v_min numeric;
  v_cost numeric;
  v_seen integer[] := ARRAY[]::integer[];
  v_oferta_id uuid;
  v_count integer;
BEGIN
  IF p_oferta_id IS NULL OR p_proveedor_id IS NULL
     OR p_escalas IS NULL OR jsonb_typeof(p_escalas) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Oferta, proveedor y escalas son obligatorios';
  END IF;
  IF jsonb_array_length(p_escalas) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La escalera de G4 está vacía';
  END IF;

  -- Validar toda la entrada antes de tocar las escalas existentes.
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_escalas)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_item -> 'min_qty') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_item -> 'unit_cost') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Escala G4 con formato inválido';
    END IF;
    v_min := (v_item ->> 'min_qty')::numeric;
    v_cost := (v_item ->> 'unit_cost')::numeric;
    IF v_min < 1 OR v_min > 2147483647 OR v_min <> trunc(v_min) OR v_cost <= 0 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cantidad o costo G4 inválido';
    END IF;
    IF v_min::integer = ANY(v_seen) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cantidad G4 duplicada';
    END IF;
    v_seen := array_append(v_seen, v_min::integer);
  END LOOP;

  -- Serializa llamadas para la misma oferta y comprueba que pertenece a G4.
  SELECT o.id INTO v_oferta_id
  FROM public.producto_proveedor_ofertas AS o
  JOIN public.proveedores AS p ON p.id = o.proveedor_id
  WHERE o.id = p_oferta_id AND o.proveedor_id = p_proveedor_id AND p.code = 'g4_mx'
  FOR UPDATE OF o;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Oferta y proveedor G4 no coinciden';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.producto_precio_escalas AS e
    WHERE e.oferta_id = p_oferta_id AND e.source_field = 'g4_precios_escala'
      AND e.proveedor_id IS DISTINCT FROM p_proveedor_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Las escalas G4 pertenecen a otro proveedor';
  END IF;

  DELETE FROM public.producto_precio_escalas
  WHERE oferta_id = p_oferta_id AND proveedor_id = p_proveedor_id
    AND source_field = 'g4_precios_escala';

  INSERT INTO public.producto_precio_escalas
    (oferta_id, proveedor_id, min_qty, max_qty, unit_cost, currency, source_field)
  SELECT p_oferta_id, p_proveedor_id, x.min_qty::integer, NULL,
         x.unit_cost, 'MXN', 'g4_precios_escala'
  FROM jsonb_to_recordset(p_escalas) AS x(min_qty numeric, unit_cost numeric);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> jsonb_array_length(p_escalas) THEN
    RAISE EXCEPTION 'La cantidad de escalas insertadas no coincide con la solicitada';
  END IF;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_g4_product_price_scales_v1(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_g4_product_price_scales_v1(uuid, uuid, jsonb)
  TO service_role;

COMMIT;
