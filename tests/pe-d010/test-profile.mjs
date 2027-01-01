import assert from "node:assert/strict";
import { validatePricingProfile, D010_RULE_SET_ID } from "../../supabase/functions/recompute-catalog-price-cache-v2/pricing-profile.ts";

const base = { mode: "dry_run", idempotency_key: "pe-d010-prueba-001", pricing_profile: "d010_candidate" };
assert.equal(D010_RULE_SET_ID,"9e428b46-7bf9-4c2c-8260-272ffdcb70e6");
assert.equal(validatePricingProfile({ mode:"shadow_write", idempotency_key:"legacy-key" }),null);
assert.equal(validatePricingProfile(base),"d010_dry_run_requires_product_ids");
assert.equal(validatePricingProfile({...base,product_ids:["8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d"]}),null);
assert.equal(validatePricingProfile({...base,mode:"shadow_write"}),null);
assert.equal(validatePricingProfile({...base,mode:"shadow_write",product_ids:["id"]}),"d010_shadow_requires_full_catalog");
assert.equal(validatePricingProfile({...base,idempotency_key:"legacy-key"}),"d010_idempotency_key_required");
console.log("PASS: 7 comprobaciones del perfil Edge.");
