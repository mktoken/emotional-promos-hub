import { createHash } from "node:crypto";
import { resolveForPromotionalApiCost } from "./forpromotional-api-cost.ts";

export type ApiObject = Record<string, unknown>;

export type ReconciledForPromotionalVariant = {
  variantKey: string;
  providerSku: string;
  variantSku: string;
  categories: string[];
  subcategories: string[];
  apiOccurrences: number;
  item: ApiObject;
  sourceItems: ApiObject[];
  unitCost: number | null;
  stockQty: number | null;
  commercialMode: string;
  costSource: string;
  invalidReason: string | null;
  conflictFields: string[];
};

export type ForPromotionalReconciliation = {
  sourceRecords: number;
  uniqueVariants: number;
  duplicateRecords: number;
  invalidRecords: number;
  variants: ReconciledForPromotionalVariant[];
  sourceFingerprintInput: string;
};

export type LocalOfferIdentity = {
  providerSku: string;
  variantSku: string;
  publicMappingCount: number;
};

export type LocalAbsenceSummary = {
  absentVariants: LocalOfferIdentity[];
  absentVariantCount: number;
  absentBaseSkuCount: number;
  variantsWithBasePresent: number;
  affectedPublicOffers: number;
  affectedPublicLinks: number;
  baseAndVariantAbsenceSameSet: boolean;
};

export function cleanForPromotionalText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

export function normalizeForPromotionalKeyPart(value: unknown): string {
  return cleanForPromotionalText(value)?.toUpperCase().replace(/\s+/g, "_") ?? "";
}

export function buildForPromotionalVariantSku(item: ApiObject): string {
  return [
    "FP",
    normalizeForPromotionalKeyPart(item["id_articulo"]),
    normalizeForPromotionalKeyPart(item["id_artd"]),
    normalizeForPromotionalKeyPart(item["modelo"]),
    normalizeForPromotionalKeyPart(item["color"]),
    normalizeForPromotionalKeyPart(item["talla"]),
  ].join("|");
}

const identityFields = ["id_articulo", "id_artd", "modelo", "color", "talla"] as const;

function validIdentityPart(value: unknown): boolean {
  return value === null || value === undefined
    || (typeof value === "string" && !value.includes("|"))
    || (typeof value === "number" && Number.isFinite(value));
}

function displayIdentityPart(value: unknown): string {
  return cleanForPromotionalText(value)?.toUpperCase().replace(/\s+/g, " ") ?? "";
}

function identitySignature(item: ApiObject): string {
  return JSON.stringify(identityFields.map((field) => displayIdentityPart(item[field])));
}

// Provider responses are JSON. Sort object keys for stable fingerprints when
// the same records arrive in a different order or with reordered properties.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as ApiObject;
    return `{${Object.keys(object).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(object[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Private candidate evidence. These are parsed API records, not HTTP bytes. */
export function buildForPromotionalVariantEvidence(variant: ReconciledForPromotionalVariant) {
  return {
    schema_version: 1,
    source: "forpromotional.api.products",
    variant_key: variant.variantKey,
    raw_records: variant.sourceItems,
  };
}

/** Check the offer itself against the variant, without trusting a shared base payload. */
export function validateForPromotionalOfferIdentity(
  variant: ReconciledForPromotionalVariant,
  rawProviderSku: unknown,
  offer: ApiObject,
): string[] {
  const fields: string[] = [];
  if (typeof rawProviderSku !== "string"
      || cleanForPromotionalText(rawProviderSku)?.toUpperCase() !== variant.providerSku) {
    fields.push("provider_sku");
  }
  if (variant.variantSku !== variant.variantKey || offer["variant_sku"] !== variant.variantSku) {
    fields.push("variant_sku");
  }
  if (variant.sourceItems.length === 0 || variant.sourceItems.length !== variant.apiOccurrences
      || variant.sourceItems.some((item) =>
        identityFields.some((field) => !validIdentityPart(item[field]))
        || !cleanForPromotionalText(item["id_articulo"])
        || buildForPromotionalVariantSku(item) !== variant.variantKey
        || identitySignature(item) !== identitySignature(variant.item)
        || cleanForPromotionalText(item["id_articulo"])?.toUpperCase() !== variant.providerSku
      )) {
    fields.push("source_identity");
  }
  for (const [offerField, sourceField, normalizedKey] of [
    ["color_nombre", "color", false],
    ["modelo", "modelo", false],
    ["talla", "talla", true],
  ] as const) {
    if (!Object.prototype.hasOwnProperty.call(offer, offerField)
        || !validIdentityPart(offer[offerField])
        || (normalizedKey
          ? normalizeForPromotionalKeyPart(offer[offerField]) !== normalizeForPromotionalKeyPart(variant.item[sourceField])
          : displayIdentityPart(offer[offerField]) !== displayIdentityPart(variant.item[sourceField]))) {
      fields.push(offerField);
    }
  }
  return fields;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/[^0-9.-]/g, "");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export const FORPROMOTIONAL_FINGERPRINT_VERSION = 3;

export type ForPromotionalSnapshotBinding = {
  candidateId: string;
  fingerprintVersion: number;
  fingerprint: string;
  recordCount: number;
  uniqueCount: number;
  duplicateCount: number;
};

/** A page or retry must describe the same complete snapshot. */
export function matchesForPromotionalSnapshotBinding(
  expected: ForPromotionalSnapshotBinding,
  observed: ForPromotionalSnapshotBinding,
): boolean {
  return Boolean(expected.candidateId)
    && expected.fingerprintVersion === FORPROMOTIONAL_FINGERPRINT_VERSION
    && /^[0-9a-f]{64}$/.test(expected.fingerprint)
    && Number.isSafeInteger(expected.recordCount) && expected.recordCount > 0
    && Number.isSafeInteger(expected.uniqueCount) && expected.uniqueCount > 0
    && Number.isSafeInteger(expected.duplicateCount) && expected.duplicateCount >= 0
    && expected.recordCount === expected.uniqueCount + expected.duplicateCount
    && expected.candidateId === observed.candidateId
    && expected.fingerprintVersion === observed.fingerprintVersion
    && expected.fingerprint === observed.fingerprint
    && expected.recordCount === observed.recordCount
    && expected.uniqueCount === observed.uniqueCount
    && expected.duplicateCount === observed.duplicateCount;
}

export function forPromotionalStockBucket(qty: number): "disponible" | "bajo" | "agotado" {
  return qty >= 50 ? "disponible" : qty >= 1 ? "bajo" : "agotado";
}

// PostgreSQL's C collation orders UTF-8 strings by Unicode code point.
function compareCodePoints(left: string, right: string): number {
  // Without surrogates, UTF-16 code unit order is code point order. Comparing
  // directly avoids two array allocations per comparison (CPU limit, HTTP 546).
  if (!/[\uD800-\uDFFF]/.test(left) && !/[\uD800-\uDFFF]/.test(right)) {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  const a = Array.from(left, (part) => part.codePointAt(0)!);
  const b = Array.from(right, (part) => part.codePointAt(0)!);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/** Canonical JSON shared with the proposed database contract. */
export function canonicalForPromotionalJson(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") {
    if (/[\u0000\uD800-\uDFFF]/u.test(value)) throw new Error("unsupported JSON string");
    return JSON.stringify(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const text = JSON.stringify(value);
    const exponent = /^(-?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/.exec(text);
    if (!exponent) return text;
    const [, sign, whole, fraction = "", power] = exponent;
    const digits = whole + fraction;
    const point = whole.length + Number(power);
    if (point <= 0) return sign + "0." + "0".repeat(-point) + digits;
    if (point >= digits.length) return sign + digits + "0".repeat(point - digits.length);
    return sign + digits.slice(0, point) + "." + digits.slice(point);
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalForPromotionalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const object = value as ApiObject;
    return "{" + Object.keys(object).sort(compareCodePoints).map((key) =>
      canonicalForPromotionalJson(key) + ":" + canonicalForPromotionalJson(object[key])
    ).join(",") + "}";
  }
  throw new Error("unsupported JSON value");
}

function evidenceNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

/** Validate the evidence using the existing commercial cost resolver. */
export function validateForPromotionalVariantEvidence(
  variant: ReconciledForPromotionalVariant,
  evidence: unknown = buildForPromotionalVariantEvidence(variant),
): string[] {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) return ["variant_evidence"];
  const proof = evidence as ApiObject;
  if (proof.schema_version !== 1 || proof.source !== "forpromotional.api.products"
      || proof.variant_key !== variant.variantKey || !Array.isArray(proof.raw_records)
      || proof.raw_records.length === 0 || proof.raw_records.length !== variant.apiOccurrences) {
    return ["variant_evidence"];
  }
  const fields = new Set<string>();
  for (const raw of proof.raw_records) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      fields.add("variant_evidence");
      continue;
    }
    const item = raw as ApiObject;
    if (identityFields.some((field) => !validIdentityPart(item[field]))
        || !cleanForPromotionalText(item.id_articulo)
        || buildForPromotionalVariantSku(item) !== variant.variantKey
        || identitySignature(item) !== identitySignature(variant.item)
        || cleanForPromotionalText(item.id_articulo)?.toUpperCase() !== variant.providerSku
        || variant.variantSku !== variant.variantKey) fields.add("source_identity");
    const price = resolveForPromotionalApiCost(item);
    const rawCost = evidenceNumber(item.precio_desc);
    if (price.manual_review || rawCost === null || rawCost <= 0
        || price.unit_cost !== rawCost || variant.unitCost !== rawCost
        || variant.costSource !== price.source) fields.add("unit_cost");
    if (price.commercial_mode !== variant.commercialMode) fields.add("commercial_mode");
    const stock = evidenceNumber(item.inventario);
    if (stock === null || stock < 0 || Math.floor(stock) !== variant.stockQty) fields.add("stock_qty");
  }
  return [...fields];
}

export function validateForPromotionalPreparedValues(
  variant: ReconciledForPromotionalVariant,
  prepared: ApiObject,
): string[] {
  const expected: ApiObject = {
    provider_sku: variant.providerSku,
    variant_sku: variant.variantSku,
    unit_cost: variant.unitCost,
    stock_qty: variant.stockQty,
    stock_status: variant.stockQty === null ? null : forPromotionalStockBucket(variant.stockQty),
    source_field: variant.costSource,
    commercial_mode: variant.commercialMode,
  };
  return Object.keys(expected).filter((field) => prepared[field] !== expected[field]);
}

function sorted(values: Set<string>): string[] {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function uniqueNumbers(values: Array<number | null>): number[] {
  return [...new Set(values.filter((value): value is number => value !== null))]
    .sort((left, right) => left - right);
}

/**
 * Reconciles one complete provider response before pagination. Category fields
 * are evidence, not identity. Conflicting commercial values are reported and
 * never resolved by choosing whichever duplicate happened to arrive last.
 */
export function reconcileForPromotionalItems(items: unknown[]): ForPromotionalReconciliation {
  const groups = new Map<string, ApiObject[]>();
  let invalidRecords = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      invalidRecords += 1;
      continue;
    }
    const item = raw as ApiObject;
    if (identityFields.some((field) => !validIdentityPart(item[field]))) {
      invalidRecords += 1;
      continue;
    }
    const providerSku = cleanForPromotionalText(item["id_articulo"]);
    if (!providerSku) {
      invalidRecords += 1;
      continue;
    }
    const variantKey = buildForPromotionalVariantSku(item);
    const existing = groups.get(variantKey) ?? [];
    existing.push(item);
    groups.set(variantKey, existing);
  }

  const variants: ReconciledForPromotionalVariant[] = [];
  for (const [variantKey, records] of groups) {
    const categories = new Set<string>();
    const subcategories = new Set<string>();
    const costs: Array<number | null> = [];
    const stocks: Array<number | null> = [];
    const sources = new Set<string>();
    const modes = new Set<string>();
    const invalidReasons = new Set<string>();

    for (const record of records) {
      const category = cleanForPromotionalText(record["categoria"]);
      const subcategory = cleanForPromotionalText(
        record["sub_categoria"] ?? record["subcategoria"],
      );
      if (category) categories.add(category);
      if (subcategory) subcategories.add(subcategory);

      const price = resolveForPromotionalApiCost(record);
      costs.push(price.manual_review ? null : price.unit_cost);
      sources.add(price.source);
      modes.add(price.commercial_mode);
      if (price.manual_review) invalidReasons.add(price.review_reason);

      const stock = toNumber(record["inventario"]);
      stocks.push(stock === null || stock < 0 ? null : Math.floor(stock));
      if (stock === null || stock < 0) invalidReasons.add("invalid_api_stock");
    }

    const validCosts = uniqueNumbers(costs);
    const validStocks = uniqueNumbers(stocks);
    const conflictFields: string[] = [];
    if (validCosts.length > 1) conflictFields.push("unit_cost");
    if (validStocks.length > 1) conflictFields.push("stock_qty");
    if (sources.size > 1) conflictFields.push("cost_source");
    if (modes.size > 1) conflictFields.push("commercial_mode");
    if (new Set(records.map(identitySignature)).size > 1) conflictFields.push("identity_key_collision");

    let representative = records[0];
    if (records.length > 1) {
      let smallest = canonicalJson(representative);
      for (let index = 1; index < records.length; index++) {
        const current = canonicalJson(records[index]);
        if (current < smallest) {
          representative = records[index];
          smallest = current;
        }
      }
    }
    const representativePrice = resolveForPromotionalApiCost(representative);
    const representativeStock = toNumber(representative["inventario"]);
    variants.push({
      variantKey,
      providerSku: cleanForPromotionalText(representative["id_articulo"])!.toUpperCase(),
      variantSku: variantKey,
      categories: sorted(categories),
      subcategories: sorted(subcategories),
      apiOccurrences: records.length,
      item: representative,
      sourceItems: records,
      unitCost: representativePrice.manual_review ? null : representativePrice.unit_cost,
      stockQty: representativeStock === null || representativeStock < 0
        ? null
        : Math.floor(representativeStock),
      commercialMode: representativePrice.commercial_mode,
      costSource: representativePrice.source,
      invalidReason: invalidReasons.size > 0 ? sorted(invalidReasons).join(",") : null,
      conflictFields,
    });
  }

  variants.sort((left, right) => left.variantKey.localeCompare(right.variantKey));
  const sourceFingerprintInput = JSON.stringify(variants.map((variant) => ({
    variant_key: variant.variantKey,
    categories: variant.categories,
    subcategories: variant.subcategories,
    api_occurrences: variant.apiOccurrences,
    unit_cost: variant.unitCost,
    stock_qty: variant.stockQty,
    commercial_mode: variant.commercialMode,
    cost_source: variant.costSource,
    invalid_reason: variant.invalidReason,
    conflict_fields: variant.conflictFields,
    evidence_version: 1,
  })));

  return {
    sourceRecords: items.length,
    uniqueVariants: variants.length,
    duplicateRecords: items.length - invalidRecords - variants.length,
    invalidRecords,
    variants,
    sourceFingerprintInput,
  };
}

export async function sha256Hex(value: string): Promise<string> {
  // Same SHA-256 over the same UTF-8 bytes. The synchronous digest avoids one
  // asynchronous WebCrypto operation per record and variant (~8,300 per capture).
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export type ForPromotionalSnapshot = {
  fingerprintVersion: number;
  fingerprint: string;
  variants: Array<{ variant_key: string; variant_hash: string; api_occurrences: number }>;
};

/**
 * Commit to the complete multiset of raw records and their variant keys.
 * Only fixed size hashes are aggregated and digest concurrency is bounded.
 */
export async function buildForPromotionalSnapshot(
  result: Pick<ForPromotionalReconciliation, "variants">,
): Promise<ForPromotionalSnapshot> {
  const rows = result.variants.map((variant) => ({
    variant_key: variant.variantKey,
    api_occurrences: variant.apiOccurrences,
    hashes: [] as string[],
  }));
  let pending: Array<Promise<void>> = [];
  for (let i = 0; i < result.variants.length; i++) {
    for (const item of result.variants[i].sourceItems) {
      const row = rows[i];
      pending.push(sha256Hex(canonicalForPromotionalJson(item)).then((hash) => {
        row.hashes.push(hash);
      }));
      if (pending.length === 32) {
        await Promise.all(pending);
        pending = [];
      }
    }
  }
  if (pending.length) await Promise.all(pending);
  const variants: ForPromotionalSnapshot["variants"] = [];
  for (let i = 0; i < rows.length; i += 32) {
    const batch = rows.slice(i, i + 32);
    const hashes = await Promise.all(batch.map((row) => sha256Hex(
      "forpromotional-variant-v3:" + canonicalForPromotionalJson(row.variant_key)
        + ":" + row.hashes.sort().join(""),
    )));
    batch.forEach((row, index) => variants.push({
      variant_key: row.variant_key,
      variant_hash: hashes[index],
      api_occurrences: row.api_occurrences,
    }));
  }
  const fingerprint = await sha256Hex(
    "forpromotional-snapshot-v3:" + variants.map((row) => row.variant_hash).sort().join(""),
  );
  return { fingerprintVersion: FORPROMOTIONAL_FINGERPRINT_VERSION, fingerprint, variants };
}

export async function fingerprintForPromotionalReconciliation(
  result: Pick<ForPromotionalReconciliation, "variants">,
): Promise<string> {
  return (await buildForPromotionalSnapshot(result)).fingerprint;
}

/** Pure equivalent of the database absence-set report, used by local tests. */
export function summarizeLocalOfferAbsences(
  apiVariants: Array<Pick<ReconciledForPromotionalVariant, "providerSku" | "variantSku">>,
  localOffers: LocalOfferIdentity[],
): LocalAbsenceSummary {
  const apiVariantKeys = new Set(
    apiVariants.map((variant) => `${variant.providerSku}\u0000${variant.variantSku}`),
  );
  const apiBaseSkus = new Set(apiVariants.map((variant) => variant.providerSku));
  const absentVariants = localOffers.filter((offer) =>
    !apiVariantKeys.has(`${offer.providerSku}\u0000${offer.variantSku}`)
  );
  const absentBaseSkus = new Set(
    absentVariants
      .filter((offer) => !apiBaseSkus.has(offer.providerSku))
      .map((offer) => offer.providerSku),
  );
  const variantsWithBasePresent = absentVariants.filter((offer) =>
    apiBaseSkus.has(offer.providerSku)
  ).length;

  return {
    absentVariants,
    absentVariantCount: absentVariants.length,
    absentBaseSkuCount: absentBaseSkus.size,
    variantsWithBasePresent,
    affectedPublicOffers: absentVariants.filter((offer) => offer.publicMappingCount > 0).length,
    affectedPublicLinks: absentVariants.reduce(
      (sum, offer) => sum + Math.max(0, offer.publicMappingCount),
      0,
    ),
    baseAndVariantAbsenceSameSet: variantsWithBasePresent === 0,
  };
}
