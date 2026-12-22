// Candidate-only staging. All writes still pass the installed V3 row guards.
import {
  buildForPromotionalVariantEvidence,
  forPromotionalStockBucket,
  normalizeForPromotionalKeyPart,
  validateForPromotionalOfferIdentity,
  validateForPromotionalPreparedValues,
  type ReconciledForPromotionalVariant,
} from "./forpromotional-reconciliation.ts";

// The Supabase query builder is thenable and is specialized by its caller.
type Database = { from: (table: string) => any };
type Row = Record<string, any>;
type PageOptions = {
  db: Database;
  variants: ReconciledForPromotionalVariant[];
  candidateId: string;
  providerId: string;
  baseGenerationId: string;
  fingerprintVersion: number;
  fingerprint: string;
};

const KEY_LIMIT = 80;
const QUERY_KEY_BYTES = 5500;
const READ_PAGE = 500;
const MAX_LOOKUP_ROWS = 10000;
const WRITE_ROWS = 100;
const WRITE_BYTES = 1024 * 1024;

function keyBatches(values: string[]): string[][] {
  const result: string[][] = [];
  let batch: string[] = [];
  let size = 0;
  for (const value of new Set(values)) {
    // Account for quoted values and URL encoding in PostgREST's in filter.
    const bytes = encodeURIComponent(value).length + 9;
    if (bytes > QUERY_KEY_BYTES) throw new Error("shadow lookup key too long");
    // The SDK does not escape every PostgREST reserved character in an in-list.
    // Use an equality filter for unusual provider SKUs.
    if (!/^[A-Za-z0-9_-]+$/.test(value)) {
      if (batch.length) result.push(batch);
      result.push([value]);
      batch = [];
      size = 0;
      continue;
    }
    if (batch.length && (batch.length >= KEY_LIMIT || size + bytes > QUERY_KEY_BYTES)) {
      result.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(value);
    size += bytes;
  }
  if (batch.length) result.push(batch);
  return result;
}

type ReadPool = <T>(work: () => PromiseLike<T>) => Promise<T>;
type LookupResult = { data: Row[] | null; count: number | null; error: { message: string } | null };

function createReadPool(): ReadPool {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(work: () => PromiseLike<T>): Promise<T> => {
    if (active >= 4) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try { return await work(); }
    finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

async function readByKeys(
  db: Database, pool: ReadPool, table: string, columns: string, key: string, keys: string[],
  filters: Record<string, string>, order: string[], label: string,
): Promise<Row[]> {
  let totalRows = 0;
  const results = await Promise.all(keyBatches(keys).map(async (batch) => {
    const rows: Row[] = [];
    let offset = 0;
    let expected: number | null = null;
    do {
      let query = db.from(table).select(columns, { count: "exact" });
      query = batch.length === 1 && !/^[A-Za-z0-9_-]+$/.test(batch[0])
        ? query.eq(key, batch[0]) : query.in(key, batch);
      for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
      for (const column of order) query = query.order(column, { ascending: true });
      const { data, count, error } = await pool<LookupResult>(() => query.range(offset, offset + READ_PAGE - 1));
      if (error) throw new Error(label + ": " + error.message);
      if (!Array.isArray(data) || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0
          || count > MAX_LOOKUP_ROWS || totalRows + data.length > MAX_LOOKUP_ROWS
          || (expected !== null && count !== expected)
          || data.length > count - offset || (data.length === 0 && offset < count)) {
        throw new Error(label + ": incomplete or unstable lookup");
      }
      expected = count;
      totalRows += data.length;
      rows.push(...data);
      offset += data.length;
    } while (expected !== null && offset < expected);
    return rows;
  }));
  return results.flat();
}

function group(rows: Row[], field: string): Map<string, Row[]> {
  const result = new Map<string, Row[]>();
  for (const row of rows) {
    const key = String(row[field]);
    const list = result.get(key) ?? [];
    list.push(row);
    result.set(key, list);
  }
  return result;
}

async function writeRows(db: Database, table: string, rows: Row[], conflict: string, label: string) {
  const encoder = new TextEncoder();
  let batch: Row[] = [];
  let bytes = 0;
  const flush = async () => {
    if (!batch.length) return;
    const { error } = await db.from(table).upsert(batch, { onConflict: conflict });
    if (error) throw new Error(label + ": " + error.message);
    batch = [];
    bytes = 0;
  };
  for (const row of rows) {
    const size = encoder.encode(JSON.stringify(row)).byteLength + 1;
    if (batch.length && (batch.length >= WRITE_ROWS || bytes + size > WRITE_BYTES)) await flush();
    batch.push(row);
    bytes += size;
  }
  await flush();
}

export async function stageForPromotionalShadowPage(options: PageOptions) {
  const { db, variants, candidateId, providerId, baseGenerationId, fingerprintVersion, fingerprint } = options;
  const binding = { fingerprint_version: fingerprintVersion, source_fingerprint: fingerprint };
  const pool = createReadPool();
  const eligible = variants.filter((v) => !v.conflictFields.length && !v.invalidReason
    && v.unitCost !== null && v.unitCost > 0 && v.stockQty !== null
    && v.costSource === "forpromotional.api.precio_desc");
  const raw = group(await readByKeys(db, pool, "provider_raw_products", "id,provider_sku",
    "provider_sku", eligible.map((v) => v.providerSku), { proveedor_id: providerId },
    ["id"], "shadow raw lookup"), "provider_sku");

  // Query by raw IDs, the leading key of the existing offer lookup index.
  // Apply the exact variant SKU and size predicates locally.
  const rawIds = [...raw.values()].filter((rows) => rows.length === 1).map((rows) => String(rows[0].id));
  const offers = group(await readByKeys(db, pool, "producto_proveedor_ofertas",
    "id,provider_raw_product_id,activo,variant_sku,color_nombre,modelo,talla",
    "provider_raw_product_id", rawIds, { proveedor_id: providerId, color_code: "" },
    ["id"], "shadow offer lookup"), "variant_sku");
  const matched = new Map<string, Row>();
  for (const v of eligible) {
    const r = raw.get(v.providerSku) ?? [];
    if (r.length !== 1) continue;
    const o = (offers.get(v.variantSku) ?? []).filter((row) =>
      row.provider_raw_product_id === r[0].id
        && row.talla === normalizeForPromotionalKeyPart(v.item.talla));
    if (o.length === 1 && !validateForPromotionalOfferIdentity(v, r[0].provider_sku, o[0]).length) {
      matched.set(v.variantKey, o[0]);
    }
  }
  const offerIds = [...matched.values()].map((o) => String(o.id));
  const [scaleRows, stockRows, mapRows] = await Promise.all([
    readByKeys(db, pool, "producto_precio_escalas", "id,oferta_id,min_qty,max_qty", "oferta_id",
      offerIds, { proveedor_id: providerId }, ["id"], "shadow scale lookup"),
    readByKeys(db, pool, "producto_proveedor_stock", "id,oferta_id", "oferta_id",
      offerIds, { proveedor_id: providerId }, ["id"], "shadow stock lookup"),
    readByKeys(db, pool, "producto_b2b_oferta_map", "oferta_id,producto_b2b_id,provider_code", "oferta_id",
      offerIds, { provider_code: "forpromotional" }, ["oferta_id", "producto_b2b_id"], "shadow mapping lookup"),
  ]);
  const scales = group(scaleRows, "oferta_id");
  const stocks = group(stockRows, "oferta_id");
  const mappings = group(mapRows, "oferta_id");
  const products = [...new Set(mapRows.map((row) => row.producto_b2b_id).filter((id) => id !== null))];
  const base = group(await readByKeys(db, pool, "catalog_price_cache_v2_shadow", "product_id",
    "product_id", products, { generation_id: baseGenerationId }, ["product_id"],
    "candidate base lookup"), "product_id");

  const variantRows: Row[] = [];
  const costRows: Row[] = [];
  const exceptionRows: Row[] = [];
  const reasons: Record<string, number> = {};
  const costOffers = new Set<string>();
  const variantKeys = new Set<string>();
  const timestamp = new Date().toISOString();
  for (const v of variants) {
    if (variantKeys.has(v.variantKey)) throw new Error("duplicate shadow variant key");
    variantKeys.add(v.variantKey);
    const p = v.item;
    let state = "api_only";
    let offerId: string | null = null;
    let scaleId: string | null = null;
    let stockId: string | null = null;
    let productId: string | null = null;
    const exception = (reason: string, details: Row) => {
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      exceptionRows.push({ candidate_id: candidateId, ...binding, provider_sku: v.providerSku,
        variant_key: v.variantKey, reason, details });
    };
    if (v.conflictFields.length) {
      state = "ambiguous";
      exception("duplicate_variant_conflict", { fields: v.conflictFields, occurrences: v.apiOccurrences });
    } else if (v.invalidReason || v.unitCost === null || v.unitCost <= 0 || v.stockQty === null
        || v.costSource !== "forpromotional.api.precio_desc") {
      state = "invalid";
      exception(v.invalidReason || "invalid_api_cost_or_stock", { source: v.costSource, commercial_mode: v.commercialMode });
    } else {
      const r = raw.get(v.providerSku) ?? [];
      if (r.length > 1) {
        state = "ambiguous";
        exception("raw_product_not_unique", { matches: Math.min(r.length, 2) });
      } else if (r.length === 1) {
        const o = (offers.get(v.variantSku) ?? []).filter((row) =>
          row.provider_raw_product_id === r[0].id
            && row.talla === normalizeForPromotionalKeyPart(p.talla));
        if (o.length > 1) {
          state = "ambiguous";
          exception("active_offer_not_unique", { matches: Math.min(o.length, 3) });
        } else if (o.length === 1) {
          offerId = o[0].id;
          const mismatch = validateForPromotionalOfferIdentity(v, r[0].provider_sku, o[0]);
          if (mismatch.length) {
            state = "ambiguous";
            exception("offer_variant_identity_mismatch", { fields: mismatch, offer_id: offerId });
          } else {
            const s = scales.get(offerId!) ?? [];
            const st = stocks.get(offerId!) ?? [];
            const m = mappings.get(offerId!) ?? [];
            if (s.length === 1) scaleId = s[0].id;
            if (st.length === 1) stockId = st[0].id;
            if (!m.length) state = "unpublished";
            else if (m.length !== 1) {
              state = "ambiguous";
              exception("public_mapping_not_unique", { matches: Math.min(m.length, 3) });
            } else {
              productId = m[0].producto_b2b_id;
              if (o[0].activo !== true || s.length !== 1 || Number(s[0].min_qty) < 1
                  || s[0].max_qty !== null || st.length !== 1) {
                state = "ambiguous";
                exception("public_offer_not_atomic_compatible", { offer_active: o[0].activo === true,
                  scale_matches: Math.min(s.length, 2), stock_matches: Math.min(st.length, 2) });
              } else {
                const b = base.get(String(productId)) ?? [];
                if (b.length !== 1) {
                  state = "ambiguous";
                  exception("public_product_not_in_base_generation", { matches: Math.min(b.length, 2) });
                } else {
                  state = "publishable";
                  if (costOffers.has(offerId!)) throw new Error("duplicate shadow cost offer");
                  costOffers.add(offerId!);
                  const cost = { candidate_id: candidateId, ...binding, offer_id: offerId, scale_id: scaleId,
                    stock_id: stockId, product_id: productId, provider_sku: v.providerSku,
                    variant_sku: v.variantSku, unit_cost: v.unitCost, currency: "MXN", source_field: v.costSource,
                    factor: 1, supplier_moq: s[0].min_qty, stock_qty: v.stockQty,
                    stock_status: forPromotionalStockBucket(v.stockQty), commercial_mode: v.commercialMode,
                    control_data: { precio: p.precio ?? null, precio_desc: p.precio_desc ?? null,
                      opc_promo: p.opc_promo ?? null, opc_unico: p.opc_unico ?? null, desc_promo: p.desc_promo ?? null },
                    api_seen_at: timestamp };
                  if (validateForPromotionalPreparedValues(v, cost).length) {
                    throw new Error("El costo preparado no corresponde a la variante");
                  }
                  costRows.push(cost);
                }
              }
            }
          }
        }
      }
    }
    variantRows.push({ candidate_id: candidateId, ...binding, variant_key: v.variantKey,
      provider_sku: v.providerSku, variant_sku: v.variantSku, categories: v.categories,
      subcategories: v.subcategories, api_occurrences: v.apiOccurrences, unit_cost: v.unitCost,
      stock_qty: v.stockQty, stock_status: v.stockQty === null ? null : forPromotionalStockBucket(v.stockQty),
      commercial_mode: v.commercialMode, source_field: v.costSource, publication_state: state,
      offer_id: offerId, scale_id: scaleId, stock_id: stockId, product_id: productId,
      control_data: { variant_evidence: buildForPromotionalVariantEvidence(v), precio: p.precio ?? null,
        precio_desc: p.precio_desc ?? null, opc_promo: p.opc_promo ?? null, opc_unico: p.opc_unico ?? null,
        desc_promo: p.desc_promo ?? null, categories: v.categories, subcategories: v.subcategories,
        conflict_fields: v.conflictFields }, api_seen_at: timestamp, updated_at: timestamp });
  }

  // Cost guards read the variant rows, so commit all variants before costs.
  // Every request is guarded and retryable, although the page spans requests.
  await writeRows(db, "forpromotional_atomic_variant_shadow", variantRows, "candidate_id,variant_key", "variant shadow write");
  await writeRows(db, "forpromotional_atomic_cost_shadow", costRows, "candidate_id,offer_id", "shadow cost write");
  await writeRows(db, "forpromotional_atomic_exceptions", exceptionRows,
    "candidate_id,provider_sku,variant_key,reason", "shadow exception write");
  return { staged: costRows.length, privateStaged: variantRows.length,
    exceptions: exceptionRows.length, exceptionReasons: reasons };
}
