-- Candidato local. Requiere revisión y autorización antes de ejecutar.
-- Una llamada crea cabecera, partidas y evento dentro de la misma transacción.
CREATE FUNCTION public.create_formal_quote_from_lead_v1(
  p_lead_id uuid,
  p_expected_snapshot jsonb,
  p_items jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_lead public.cotizaciones_leads%ROWTYPE;
  v_quote_id uuid;
  v_updated_id uuid;
  v_tax_rate numeric;
  v_subtotal numeric;
  v_count bigint;
  v_positions bigint;
  v_min integer;
  v_max integer;
  v_invalid bigint;
  v_cliente jsonb;
BEGIN
  IF v_actor IS NULL OR public.is_staff(v_actor) IS NOT TRUE THEN
    RAISE EXCEPTION 'formal_quote_staff_required' USING ERRCODE = '42501';
  END IF;

  -- Serializa conversiones concurrentes de la misma solicitud.
  SELECT * INTO v_lead FROM public.cotizaciones_leads
  WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'formal_quote_lead_unavailable';
  END IF;

  SELECT id INTO v_quote_id FROM public.formal_quotes
  WHERE cotizacion_lead_id = p_lead_id;
  IF FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.formal_quote_items WHERE formal_quote_id = v_quote_id) THEN
      RAISE EXCEPTION 'formal_quote_existing_incomplete';
    END IF;
    RETURN jsonb_build_object('id', v_quote_id, 'created', false);
  END IF;

  IF p_expected_snapshot IS DISTINCT FROM jsonb_build_object(
    'datos_cliente', v_lead.datos_cliente,
    'articulos_cotizados', v_lead.articulos_cotizados
  ) THEN
    RAISE EXCEPTION 'formal_quote_lead_changed';
  END IF;
  IF jsonb_typeof(v_lead.datos_cliente) IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_lead.articulos_cotizados) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'formal_quote_invalid_input';
  END IF;
  IF jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) <> jsonb_array_length(v_lead.articulos_cotizados) THEN
    RAISE EXCEPTION 'formal_quote_invalid_items';
  END IF;

  SELECT count(*), count(DISTINCT i.position), min(i.position), max(i.position),
         count(*) FILTER (WHERE i.position IS NULL OR i.cantidad IS NULL OR i.cantidad <= 0
           OR i.precio_unitario IS NULL OR i.precio_unitario < 0
           OR i.precio_unitario::text IN ('NaN', 'Infinity', '-Infinity')
           OR nullif(btrim(i.modelo_comercial), '') IS NULL OR i.source IS DISTINCT FROM 'CATALOG'),
         coalesce(sum(round(i.cantidad::numeric * i.precio_unitario, 2)), 0)
  INTO v_count, v_positions, v_min, v_max, v_invalid, v_subtotal
  FROM jsonb_to_recordset(p_items) AS i(
    position integer, cantidad integer, precio_unitario numeric, modelo_comercial text, source text
  );
  IF v_invalid <> 0 OR v_positions <> v_count OR v_min <> 1 OR v_max <> v_count THEN
    RAISE EXCEPTION 'formal_quote_invalid_items';
  END IF;

  -- La cantidad y el precio de cada partida deben coincidir con la solicitud bloqueada.
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_items) AS i(
      position integer, cantidad integer, precio_unitario numeric, product_ref_id uuid, personalizacion jsonb
    )
    JOIN jsonb_array_elements(v_lead.articulos_cotizados) WITH ORDINALITY AS src(item, ordinal)
      ON src.ordinal = i.position
    WHERE jsonb_typeof(src.item) IS DISTINCT FROM 'object'
       OR i.cantidad IS DISTINCT FROM greatest(1, round(coalesce(
         nullif(coalesce(src.item->>'cantidad', src.item->>'quantity', src.item->>'qty'), '')::numeric, 1
       ))::integer)
       OR i.precio_unitario IS DISTINCT FROM coalesce(
         nullif(src.item->>'precio_unitario_estimado', '')::numeric,
         nullif(coalesce(src.item->>'precio_unitario', src.item->>'unit_price',
           src.item->>'price', src.item->>'precio'), '')::numeric, 0
       )
       OR jsonb_typeof(i.personalizacion) IS DISTINCT FROM 'object'
       OR nullif(btrim(i.personalizacion->>'oferta_id'), '') IS DISTINCT FROM nullif(btrim(src.item->>'oferta_id'), '')
       OR nullif(btrim(i.personalizacion->>'referencia_variante'), '') IS DISTINCT FROM nullif(btrim(src.item->>'referencia_variante'), '')
       OR nullif(btrim(i.personalizacion->>'sku_variante'), '') IS DISTINCT FROM nullif(btrim(src.item->>'sku_variante'), '')
       OR i.product_ref_id IS DISTINCT FROM CASE
         WHEN btrim(src.item->>'producto_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         THEN btrim(src.item->>'producto_id')::uuid ELSE null END
  ) THEN
    RAISE EXCEPTION 'formal_quote_items_do_not_match_lead';
  END IF;

  -- Conserva los datos originales del cliente y normaliza los alias ya admitidos por el CRM.
  v_cliente := v_lead.datos_cliente || jsonb_build_object(
    'nombre', coalesce(nullif(btrim(v_lead.datos_cliente->>'nombre'), ''),
      nullif(btrim(v_lead.datos_cliente->>'name'), ''), nullif(btrim(v_lead.datos_cliente->>'full_name'), ''),
      nullif(btrim(v_lead.datos_cliente->>'contact_name'), ''), nullif(btrim(v_lead.datos_cliente->>'contacto'), '')),
    'empresa', coalesce(nullif(btrim(v_lead.datos_cliente->>'empresa'), ''),
      nullif(btrim(v_lead.datos_cliente->>'company'), ''), nullif(btrim(v_lead.datos_cliente->>'company_name'), ''),
      nullif(btrim(v_lead.datos_cliente->>'razon_social'), '')),
    'email', coalesce(nullif(btrim(v_lead.datos_cliente->>'email'), ''),
      nullif(btrim(v_lead.datos_cliente->>'correo'), ''), nullif(btrim(v_lead.datos_cliente->>'mail'), '')),
    'telefono', coalesce(nullif(btrim(v_lead.datos_cliente->>'telefono'), ''),
      nullif(btrim(v_lead.datos_cliente->>'phone'), ''), nullif(btrim(v_lead.datos_cliente->>'tel'), '')),
    'whatsapp', coalesce(nullif(btrim(v_lead.datos_cliente->>'whatsapp'), ''),
      nullif(btrim(v_lead.datos_cliente->>'wa'), ''), nullif(btrim(v_lead.datos_cliente->>'whats'), ''))
  );

  INSERT INTO public.formal_quotes(cotizacion_lead_id, cliente, assigned_to, created_by, subtotal)
  VALUES (p_lead_id, v_cliente, coalesce(v_lead.assigned_to, v_actor), v_actor, v_subtotal)
  ON CONFLICT (cotizacion_lead_id) WHERE cotizacion_lead_id IS NOT NULL DO NOTHING
  RETURNING id, tax_rate INTO v_quote_id, v_tax_rate;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'formal_quote_already_exists_refresh';
  END IF;

  -- Solo columnas del mapeo existente. Los importes iniciales se calculan a partir de cantidad y precio.
  INSERT INTO public.formal_quote_items(
    formal_quote_id, position, source, product_ref_id, clave_producto, modelo_comercial,
    descripcion, color, imagen_url, cantidad, unidad, precio_unitario, descuento_pct,
    subtotal, personalizacion, print_method, print_colors, setup_fee, print_unit_price, notes, notes_internal
  )
  SELECT v_quote_id, i.position, 'CATALOG', i.product_ref_id, i.clave_producto, i.modelo_comercial,
    i.descripcion, i.color, i.imagen_url, i.cantidad, 'PZA', i.precio_unitario, 0,
    round(i.cantidad::numeric * i.precio_unitario, 2), coalesce(i.personalizacion, '{}'::jsonb),
    null, null, 0, 0, null, i.notes_internal
  FROM jsonb_to_recordset(p_items) AS i(
    position integer, product_ref_id uuid, clave_producto text, modelo_comercial text,
    descripcion text, color text, imagen_url text, cantidad integer, precio_unitario numeric,
    personalizacion jsonb, notes_internal text
  );

  UPDATE public.formal_quotes
  SET tax_amount = round(v_subtotal * v_tax_rate, 2),
      total = v_subtotal + round(v_subtotal * v_tax_rate, 2)
  WHERE id = v_quote_id RETURNING id INTO v_updated_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'formal_quote_update_failed';
  END IF;

  INSERT INTO public.formal_quote_events(formal_quote_id, event_type, payload, actor_id)
  VALUES (v_quote_id, 'CREATED',
    jsonb_build_object('from_lead', p_lead_id, 'items', v_count), v_actor);
  RETURN jsonb_build_object('id', v_quote_id, 'created', true);
END;
$$;

REVOKE ALL ON FUNCTION public.create_formal_quote_from_lead_v1(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_formal_quote_from_lead_v1(uuid, jsonb, jsonb) TO authenticated;
