-- Additional synthetic products for the isolated real-handler test.
CREATE INDEX ON public.provider_raw_products(proveedor_id,provider_sku);
CREATE INDEX ON public.producto_proveedor_ofertas(provider_raw_product_id,proveedor_id,variant_sku,color_code,talla);
CREATE INDEX ON public.producto_precio_escalas(oferta_id,proveedor_id);
CREATE INDEX ON public.producto_proveedor_stock(oferta_id,proveedor_id);
CREATE INDEX ON public.producto_b2b_oferta_map(oferta_id,provider_code);
CREATE INDEX ON public.producto_b2b_oferta_map(producto_b2b_id,provider_code);
INSERT INTO public.productos_b2b SELECT md5('product'||i)::uuid FROM generate_series(2, :n) i;
INSERT INTO public.provider_raw_products(id,proveedor_id,provider_sku,activo)
 SELECT md5('raw'||i)::uuid,md5('provider')::uuid,'TEST'||lpad(i::text,6,'0'),true
 FROM generate_series(2, :n) i;
INSERT INTO public.producto_proveedor_ofertas
 (id,provider_raw_product_id,proveedor_id,variant_sku,color_code,color_nombre,modelo,talla,activo)
 SELECT md5('offer'||i)::uuid,md5('raw'||i)::uuid,md5('provider')::uuid,
 'FP|TEST'||lpad(i::text,6,'0')||'|D'||lpad(i::text,6,'0')||'|MODELO_'||lpad(i::text,6,'0')||'|AZUL|',
 '','AZUL','MODELO '||lpad(i::text,6,'0'),'',true FROM generate_series(2, :n) i;
INSERT INTO public.producto_precio_escalas(id,oferta_id,proveedor_id,min_qty,unit_cost,currency,source_field)
 SELECT md5('scale'||i)::uuid,md5('offer'||i)::uuid,md5('provider')::uuid,1,50,'MXN','synthetic'
 FROM generate_series(2, :n) i;
INSERT INTO public.producto_proveedor_stock(id,oferta_id,proveedor_id,cantidad,disponibilidad)
 SELECT md5('stock'||i)::uuid,md5('offer'||i)::uuid,md5('provider')::uuid,10,'bajo'
 FROM generate_series(2, :n) i;
INSERT INTO public.producto_b2b_oferta_map
 SELECT md5('offer'||i)::uuid,md5('product'||i)::uuid,'forpromotional' FROM generate_series(2, :n) i;
INSERT INTO public.catalog_price_cache_v2_shadow
 (generation_id,product_id,rule_set_id,public_price_status,price_before_tax_mxn,currency,minimum_quantity,calculation_version,computed_at)
 SELECT md5('base')::uuid,md5('product'||i)::uuid,md5('rules')::uuid,'priced',100,'MXN',1,'synthetic',now()
 FROM generate_series(2, :n) i;
UPDATE public.catalog_price_cache_v2_generations
 SET candidate_count=:n,processed_count=:n,priced_count=:n WHERE id=md5('base')::uuid;
ANALYZE public.provider_raw_products;
ANALYZE public.producto_proveedor_ofertas;
ANALYZE public.producto_precio_escalas;
ANALYZE public.producto_proveedor_stock;
ANALYZE public.producto_b2b_oferta_map;
ANALYZE public.catalog_price_cache_v2_shadow;
