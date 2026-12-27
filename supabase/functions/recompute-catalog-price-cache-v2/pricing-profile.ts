export const D010_RULE_SET_ID = "9e428b46-7bf9-4c2c-8260-272ffdcb70e6";
export const D010_RULE_SET_VERSION = "2026-01-d010-candidate";

type ProfileRequest = {
  mode: "dry_run" | "shadow_write";
  idempotency_key: string;
  pricing_profile?: "d010_candidate";
  product_ids?: readonly string[];
};

// La ruta histórica conserva su contrato. El perfil D-010 es explícito y acotado.
export function validatePricingProfile(request: ProfileRequest): string | null {
  if (!request.pricing_profile) return null;
  if (!/^pe-d010-[A-Za-z0-9._:-]{8,190}$/.test(request.idempotency_key)) {
    return "d010_idempotency_key_required";
  }
  if (request.mode === "dry_run" && !request.product_ids?.length) {
    return "d010_dry_run_requires_product_ids";
  }
  if (request.mode === "shadow_write" && request.product_ids !== undefined) {
    return "d010_shadow_requires_full_catalog";
  }
  return null;
}

