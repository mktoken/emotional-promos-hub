import { D010_RULE_SET_ID, validatePricingProfile } from "./pricing-profile.ts";

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Esperado ${expected}, recibido ${actual}`);
}

Deno.test("D-010 conserva la ruta histórica y exige clave propia", () => {
  equal(D010_RULE_SET_ID, "9e428b46-7bf9-4c2c-8260-272ffdcb70e6");
  equal(validatePricingProfile({ mode: "shadow_write", idempotency_key: "legacy-key" }), null);
  equal(validatePricingProfile({ mode: "dry_run", idempotency_key: "legacy-key", pricing_profile: "d010_candidate" }), "d010_idempotency_key_required");
});

Deno.test("D-010 limita dry-run a productos y shadow al catálogo completo", () => {
  const base = { idempotency_key: "pe-d010-prueba-001", pricing_profile: "d010_candidate" as const };
  equal(validatePricingProfile({ ...base, mode: "dry_run" }), "d010_dry_run_requires_product_ids");
  equal(validatePricingProfile({ ...base, mode: "dry_run", product_ids: ["8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d"] }), null);
  equal(validatePricingProfile({ ...base, mode: "shadow_write" }), null);
  equal(validatePricingProfile({ ...base, mode: "shadow_write", product_ids: ["id"] }), "d010_shadow_requires_full_catalog");
});
