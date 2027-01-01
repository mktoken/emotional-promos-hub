-- Exclusivo de la prueba en memoria. No ejecutar en Cloud.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.pricing_rule_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, version text UNIQUE NOT NULL,
  description text, is_active boolean NOT NULL, active_from timestamptz DEFAULT now(), active_until timestamptz
);
CREATE TABLE public.purchase_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rule_set_id uuid REFERENCES public.pricing_rule_sets(id),
  level_number integer, threshold_amount_mxn numeric, UNIQUE(rule_set_id,level_number)
);
CREATE TABLE public.margin_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rule_set_id uuid REFERENCES public.pricing_rule_sets(id),
  level_number integer, multiplier numeric, applies_to text, provider_code text, notes text
);
CREATE TABLE public.provider_pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), rule_set_id uuid REFERENCES public.pricing_rule_sets(id),
  provider_code text, base_cost_strategy text, cost_factor numeric, provider_tier_number integer,
  fallback_strategy text, requires_manual_review_on_fallback boolean, notes text,
  UNIQUE(rule_set_id,provider_code)
);
CREATE TABLE public.catalog_price_cache_v2_generations (id uuid PRIMARY KEY, rule_set_id uuid REFERENCES public.pricing_rule_sets(id));
CREATE TABLE public.catalog_price_v2_releases (id uuid PRIMARY KEY, generation_id uuid, is_current boolean);
CREATE TABLE public.productos_b2b (id uuid PRIMARY KEY);
CREATE TABLE public.producto_b2b_oferta_map (
  producto_b2b_id uuid, oferta_id uuid, provider_code text, is_primary boolean, match_score numeric,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.producto_precio_escalas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), oferta_id uuid, unit_cost numeric,
  min_qty integer, max_qty integer, source_field text
);
INSERT INTO public.pricing_rule_sets(id,name,version,is_active) VALUES
 ('2438f920-0bab-4b63-92d3-7e8f5846bd7c','Reglas Comerciales Base','2026-01',true),
 ('6dfe8a90-ae52-4b9f-8ed1-6db22029de23','Reglas Comerciales Base','2026-01-v2-draft',false);
INSERT INTO public.purchase_levels (rule_set_id,level_number,threshold_amount_mxn)
SELECT r.id,l.n,l.amount FROM public.pricing_rule_sets r
CROSS JOIN (VALUES (1,1500),(2,3500),(3,6000),(4,15000),(5,25000),(6,55000)) l(n,amount);
INSERT INTO public.margin_tiers (rule_set_id,level_number,multiplier,applies_to,provider_code)
SELECT r.id,l.n,
       CASE WHEN r.version='2026-01-v2-draft' AND l.n=4 THEN 1.25
            WHEN r.version='2026-01-v2-draft' AND l.n=6 THEN 1.19 ELSE l.mult END,
       'product',p.provider
FROM public.pricing_rule_sets r
CROSS JOIN (VALUES (1,1.75::numeric),(2,1.55),(3,1.32),(4,1.27),(5,1.23),(6,1.20)) l(n,mult)
CROSS JOIN (VALUES (NULL::text),('g4_mx')) p(provider);
UPDATE public.margin_tiers SET multiplier=1.85 WHERE level_number=1 AND provider_code='g4_mx';
INSERT INTO public.provider_pricing_rules
  (rule_set_id,provider_code,base_cost_strategy,cost_factor,provider_tier_number,
   fallback_strategy,requires_manual_review_on_fallback)
SELECT r.id,p.provider,p.strategy,p.factor,p.tier,'manual_review',true
FROM public.pricing_rule_sets r
CROSS JOIN (VALUES ('cdo_mx','list_price',1.0::numeric,NULL::integer),
                   ('forpromotional','list_price_factor',1.03,NULL),
                   ('g4_mx','provider_tier_n',1.0,5)) p(provider,strategy,factor,tier);
INSERT INTO public.catalog_price_cache_v2_generations VALUES
 ('6f0f7b21-0b21-4f8d-9a27-3e1f6d5c8b40','6dfe8a90-ae52-4b9f-8ed1-6db22029de23');
INSERT INTO public.catalog_price_v2_releases VALUES
 ('4fdf6140-20fe-4aa8-add9-02ec20ecedd7','6f0f7b21-0b21-4f8d-9a27-3e1f6d5c8b40',true);
INSERT INTO public.productos_b2b VALUES
 ('8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d'),
 ('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
INSERT INTO public.producto_b2b_oferta_map
  (producto_b2b_id,oferta_id,provider_code,is_primary) VALUES
 ('8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d','00000000-0000-4000-8000-000000000011','cdo_mx',true),
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','forpromotional',true),
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013','g4_mx',true);
INSERT INTO public.producto_precio_escalas (oferta_id,unit_cost,min_qty,max_qty,source_field) VALUES
 ('00000000-0000-4000-8000-000000000011',2.12,1,NULL,'variant.net_price'),
 ('00000000-0000-4000-8000-000000000012',100,1,NULL,'fixture'),
 ('00000000-0000-4000-8000-000000000013',9,1,249,'fixture'),
 ('00000000-0000-4000-8000-000000000013',8,250,NULL,'fixture');

