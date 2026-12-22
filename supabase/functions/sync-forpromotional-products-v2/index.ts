// Edge Function: sync-forpromotional-products
// Build 2 — sincronización ForPromotional / 4Promotional hacia tablas multi-proveedor.
// - default mode = dry_run (no escribe).
// - soft-delete DESACTIVADO (pendiente confirmar 2 corridas exitosas).
// - vínculo a productos_b2b: siempre null.
// - no expone tokens, payloads completos, costos, URLs ni proveedor en la respuesta.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { loadForPromotionalSourcePage } from "../_shared/forpromotional-source-page.ts";
import { captureForPromotionalInBatches } from "../_shared/forpromotional-source-batches.ts";
import { resolveForPromotionalApiCost } from "../_shared/forpromotional-api-cost.ts";
import {
  buildForPromotionalSnapshot,
  buildForPromotionalVariantEvidence,
  forPromotionalStockBucket,
  validateForPromotionalPreparedValues,
  validateForPromotionalVariantEvidence,
  normalizeForPromotionalKeyPart,
  reconcileForPromotionalItems,
  validateForPromotionalOfferIdentity,
} from "../_shared/forpromotional-reconciliation.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

const PROVIDER_CODE = "forpromotional";
const ENDPOINT = "https://api-external-clients.4promotional.net/api/products";

// Columnas esperadas (validación previa a escribir)
const EXPECTED_COLUMNS: Record<string, string[]> = {
  provider_raw_products: [
    "id","proveedor_id","provider_sku","batch_id","raw_payload",
    "nombre","descripcion","categoria","subcategoria",
    "productos_b2b_id","activo","last_seen_at",
  ],
  producto_proveedor_ofertas: [
    "id","provider_raw_product_id","proveedor_id","variant_sku",
    "color_code","color_nombre","talla","material","modelo",
    "imagen_url","atributos","activo",
  ],
  producto_precio_escalas: [
    "id","oferta_id","proveedor_id","min_qty","max_qty",
    "unit_cost","currency","source_field",
  ],
  producto_proveedor_stock: [
    "id","oferta_id","proveedor_id","cantidad","disponibilidad",
  ],
};

class ProviderResponseError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.trim().replace(/[^0-9.-]/g, "");
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function cleanText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

function pickFirstImage(p: Record<string, unknown>): string | null {
  const arr = p["images"];
  if (Array.isArray(arr)) {
    for (const it of arr) {
      if (it && typeof it === "object") {
        const u = (it as Record<string, unknown>)["url_imagen"];
        if (typeof u === "string" && u.trim()) return u.trim();
      } else if (typeof it === "string" && it.trim()) {
        return it.trim();
      }
    }
  }
  const single = p["url_imagen"];
  if (typeof single === "string" && single.trim()) return single.trim();
  return null;
}

function pickPrice(
  p: Record<string, unknown>,
): ReturnType<typeof resolveForPromotionalApiCost> {
  return resolveForPromotionalApiCost(p);
}

function stockBucket(qty: number): "disponible" | "bajo" | "agotado" {
  return forPromotionalStockBucket(qty);
}

function locateProductList(data: unknown): { list: unknown[]; topLevelKeys: string[] } {
  if (Array.isArray(data)) return { list: data, topLevelKeys: ["<root_array>"] };
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const keys = Object.keys(obj);
    const candidates = ["products","productos","data","items","results","articulos"];
    for (const k of candidates) {
      const arr = obj[k];
      if (Array.isArray(arr)) return { list: arr, topLevelKeys: keys };
    }
    for (const v of Object.values(obj)) {
      if (Array.isArray(v) && v.length > 0 && typeof v[0] === "object") {
        return { list: v, topLevelKeys: keys };
      }
    }
    return { list: [], topLevelKeys: keys };
  }
  return { list: [], topLevelKeys: [] };
}

function buildOfertaAtributos(p: Record<string, unknown>) {
  const keys = [
    "composicion","capacidad","peso_unitario","caja_peso",
    "alto_caja","ancho_caja","largo_caja","piezas",
    "producto_promocion","producto_nuevo","precio_unico",
    "precio","precio_desc","opc_promo","opc_unico","desc_promo",
    "metodos_impresion","area_impresion","keywords",
  ];
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (p[k] !== undefined) out[k] = p[k];
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  const startedAt = new Date().toISOString();
  let stage = "init";

  try {
    stage = "env";
    const TOKEN = Deno.env.get("FORPROMOTIONAL_API_TOKEN") ?? "";
    const TEST_KEY = Deno.env.get("PROVIDERS_TEST_KEY") ?? "";
    const WRITE_KEY = Deno.env.get("STOCK_REFRESH_CRON_KEY") ?? "";
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!TOKEN || !TEST_KEY || !SUPABASE_URL || !SERVICE_ROLE) {
      return jsonResponse(500, {
        ok: false,
        stage,
        error_message: "Faltan secrets requeridos (FORPROMOTIONAL_API_TOKEN, PROVIDERS_TEST_KEY o credenciales Supabase).",
      });
    }

    stage = "auth";
    const url = new URL(req.url);
    if (url.searchParams.get("test_key") !== TEST_KEY) {
      return jsonResponse(401, { ok: false, stage, error_message: "test_key inválido" });
    }

    const rawMode = (url.searchParams.get("mode") ?? "dry_run").toLowerCase();
    const allowedModes = new Set(["dry_run", "shadow_write"]);
    const mode = allowedModes.has(rawMode) ? rawMode : "dry_run";

    if (mode !== "dry_run") {
      const providedWriteKey = req.headers.get("x-stock-refresh-key") ?? "";
      if (!WRITE_KEY || providedWriteKey !== WRITE_KEY) {
        return jsonResponse(403, {
          ok: false,
          stage: "auth",
          error_message: "Los modos de escritura v2 solo pueden ser invocados por el orquestador autorizado",
        });
      }
    }

    const limitRaw = url.searchParams.get("limit");
    const limit = (() => {
      if (!limitRaw) return null;
      const n = parseInt(limitRaw, 10);
      if (!Number.isFinite(n) || n <= 0) return null;
      return Math.min(n, 5000);
    })();

    const offsetRaw = url.searchParams.get("offset");
    const offset = (() => {
      if (!offsetRaw) return 0;
      const n = parseInt(offsetRaw, 10);
      if (!Number.isFinite(n) || n < 0) return 0;
      return n;
    })();

    const candidateId = cleanText(url.searchParams.get("candidate_id"));
    if (mode === "shadow_write" && !candidateId) {
      return jsonResponse(400, {
        ok: false,
        stage: "params",
        error_message: "candidate_id es obligatorio para shadow_write",
      });
    }

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false },
    });

    // Validación de columnas esperadas
    stage = "schema_check";
    const tableNames = Object.keys(EXPECTED_COLUMNS);
    const { data: cols, error: colsErr } = await supabase
      .from("information_schema.columns" as never)
      .select("table_name,column_name")
      .in("table_name", tableNames as never)
      .eq("table_schema", "public");

    // information_schema no es accesible directamente vía PostgREST — usar RPC alternativa con select directo.
    // Hacemos un check ligero: SELECT 0 row de cada tabla con las columnas esperadas.
    if (colsErr) {
      // Fallback: probar acceso real seleccionando columnas esperadas (limit 0).
      for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
        const { error: probeErr } = await supabase
          .from(table)
          .select(columns.join(","))
          .limit(0);
        if (probeErr) {
          return jsonResponse(500, {
            ok: false,
            stage,
            error_message: `Esquema inesperado en tabla ${table}: ${probeErr.message}`,
          });
        }
      }
    } else if (Array.isArray(cols)) {
      const present: Record<string, Set<string>> = {};
      for (const r of cols as Array<{ table_name: string; column_name: string }>) {
        if (!present[r.table_name]) present[r.table_name] = new Set();
        present[r.table_name].add(r.column_name);
      }
      for (const [table, expected] of Object.entries(EXPECTED_COLUMNS)) {
        const have = present[table];
        if (!have) {
          return jsonResponse(500, {
            ok: false, stage,
            error_message: `Tabla ausente: ${table}`,
          });
        }
        const missing = expected.filter((c) => !have.has(c));
        if (missing.length > 0) {
          return jsonResponse(500, {
            ok: false, stage,
            error_message: `Columnas faltantes en ${table}: ${missing.join(",")}`,
          });
        }
      }
    }

    // Resolver proveedor
    stage = "lookup_proveedor";
    const { data: prov, error: provErr } = await supabase
      .from("proveedores")
      .select("id, code")
      .eq("code", PROVIDER_CODE)
      .maybeSingle();
    if (provErr || !prov?.id) {
      return jsonResponse(500, {
        ok: false, stage,
        error_message: `Proveedor ${PROVIDER_CODE} no encontrado en tabla proveedores`,
      });
    }
    const proveedor_id = prov.id as string;
    let candidateBaseGenerationId = "";

    if (mode === "shadow_write") {
      stage = "shadow_candidate";
      const { data: candidate, error: candidateError } = await supabase
        .from("forpromotional_atomic_candidates")
        .select("id,status,provider_id,base_generation_id,catalog_generation_id,api_complete")
        .eq("id", candidateId)
        .maybeSingle();
      if (candidateError || !candidate || (candidate.status !== "building"
          && !(candidate.api_complete && ["certified", "active", "superseded"].includes(candidate.status)))) {
        return jsonResponse(409, {
          ok: false,
          stage,
          error_message: "candidate_id no existe o no está en estado building",
        });
      }
      if (candidate.provider_id !== proveedor_id) {
        return jsonResponse(409, {
          ok: false,
          stage,
          error_message: "candidate_id pertenece a otro proveedor",
        });
      }
      if (typeof candidate.base_generation_id !== "string" || !candidate.base_generation_id) {
        return jsonResponse(409, { ok: false, stage, error_message: "candidate_id sin generación base" });
      }
      candidateBaseGenerationId = candidate.base_generation_id;
    }

    // Fetch only on the first page of a new candidate. Subsequent requests
    // read the immutable, V3-bound private capture from PostgreSQL.
    const fetchProducts = async (): Promise<{ list: unknown[]; topLevelKeys: string[] }> => {
      stage = "fetch_api";
      const response = await fetch(ENDPOINT, {
        method: "GET",
        headers: { authorization: `Bearer ${TOKEN}`, accept: "application/json" },
      });
      if (!response.ok) throw new ProviderResponseError(response.status, "HTTP " + response.status);
      stage = "parse";
      let parsed: unknown;
      try {
        parsed = JSON.parse(await response.text());
      } catch {
        throw new ProviderResponseError(502, "Respuesta no-JSON del proveedor");
      }
      return locateProductList(parsed);
    };

    let reconciled: ReturnType<typeof reconcileForPromotionalItems>;
    let snapshot: { fingerprintVersion: number; fingerprint: string };
    let topLevelKeys: string[] = [];
    const pageLimit = limit ?? 500;
    if (mode === "shadow_write") {
      stage = "private_source";
      const page = await loadForPromotionalSourcePage({
        offset, limit: pageLimit,
        read: async () => {
          const { data, error } = await supabase.rpc("pe_forpromotional_read_source_v1", {
            p_candidate_id: candidateId, p_offset: offset, p_limit: pageLimit,
          });
          if (error) throw new Error("source page read: " + error.message);
          return data;
        },
        claim: async () => {
          const { data, error } = await supabase.rpc("pe_forpromotional_claim_source_v1", {
            p_candidate_id: candidateId,
          });
          if (error) throw new Error("source claim: " + error.message);
          if (data?.acquired === true && typeof data.claim_id === "string") return data.claim_id;
          if (data?.acquired === false) return null;
          throw new Error("source claim not confirmed");
        },
        fetchSource: async () => {
          const { list } = await fetchProducts();
          const full = reconcileForPromotionalItems(list);
          if (full.invalidRecords > 0 || full.uniqueVariants < 1
              || full.variants.some((variant) => variant.invalidReason || variant.conflictFields.length
                || validateForPromotionalVariantEvidence(variant).length > 0)) {
            throw new Error("La evidencia completa del proveedor es incompleta o inconsistente");
          }
          const manifest = await buildForPromotionalSnapshot(full);
          return {
            fingerprint: manifest.fingerprint,
            records: full.variants.flatMap((variant) => variant.sourceItems),
            manifest: manifest.variants,
          };
        },
        capture: async (source, claimId) => {
          stage = "source_capture";
          if (!candidateId) throw new Error("source capture: missing candidate");
          await captureForPromotionalInBatches(source, candidateId, claimId, async (name, params) => {
            const { data, error } = await supabase.rpc(name, params);
            if (error) throw new Error("source capture: " + error.message);
            return data;
          });
        },
      });
      snapshot = { fingerprintVersion: page.fingerprintVersion, fingerprint: page.fingerprint };
      if (page.complete) {
        const processed = page.pageVariantCount;
        const next = offset + processed;
        return jsonResponse(200, {
          ok: true, mode, candidate_id: candidateId, total_received: page.recordCount,
          offset_applied: offset, limit_applied: pageLimit, items_processed: processed,
          unique_variants: page.uniqueCount, duplicate_records: page.duplicateCount,
          source_fingerprint: page.fingerprint, fingerprint_version: page.fingerprintVersion,
          staged: 0, private_staged: 0, exceptions: 0, exception_reasons: {},
          next_offset: next < page.uniqueCount ? next : null,
          has_more: next < page.uniqueCount, already_complete: true,
        });
      }
      const local = reconcileForPromotionalItems(page.records);
      if (local.invalidRecords !== 0 || local.uniqueVariants !== page.pageVariantCount) {
        throw new Error("La página privada no coincide con sus variantes esperadas");
      }
      reconciled = { ...local, sourceRecords: page.recordCount, uniqueVariants: page.uniqueCount,
        duplicateRecords: page.duplicateCount };
    } else {
      const fetched = await fetchProducts();
      topLevelKeys = fetched.topLevelKeys;
      reconciled = reconcileForPromotionalItems(fetched.list);
      snapshot = await buildForPromotionalSnapshot(reconciled);
    }
    const sourceFingerprint = snapshot.fingerprint;
    const itemsReceived = reconciled.sourceRecords;
    const uniqueVariants = reconciled.uniqueVariants;
    const sliceEnd = limit ? offset + limit : uniqueVariants;
    const slice = mode === "shadow_write" ? reconciled.variants : reconciled.variants.slice(offset, sliceEnd);
    const nextOffset = offset + slice.length;
    const hasMore = nextOffset < uniqueVariants;
    const nextUrlSuggested = hasMore
      ? `${url.pathname}?mode=${encodeURIComponent(url.searchParams.get("mode") ?? "dry_run")}&limit=${limit ?? slice.length}&offset=${nextOffset}&test_key=<PROVIDERS_TEST_KEY>`
      : null;
    const firstKeys = slice.length > 0
      ? Object.keys(slice[0].item)
      : [];

    // Dry run: no escribe nada
    if (mode === "dry_run") {
      let withPrice = 0, requiresReview = 0, withStock = 0, withImage = 0, missingSku = 0;
      const reviewReasons = new Map<string, number>();
      const affectedSkuSample: string[] = [];
      const sampleCategoria = new Set<string>();
      for (const variant of slice) {
        const p = variant.item;
        if (!cleanText(p["id_articulo"])) missingSku++;
        const priceInfo = pickPrice(p);
        if (!priceInfo.manual_review) {
          withPrice++;
        } else {
          requiresReview++;
          reviewReasons.set(
            priceInfo.review_reason,
            (reviewReasons.get(priceInfo.review_reason) ?? 0) + 1,
          );
          const sku = cleanText(p["id_articulo"]);
          if (sku && affectedSkuSample.length < 20) affectedSkuSample.push(sku);
        }
        if (toNum(p["inventario"]) !== null) withStock++;
        if (pickFirstImage(p)) withImage++;
        const cat = cleanText(p["categoria"]);
        if (cat && sampleCategoria.size < 10) sampleCategoria.add(cat);
      }
      return jsonResponse(200, {
        ok: true,
        mode,
        provider: PROVIDER_CODE,
        total_received: itemsReceived,
        unique_variants: uniqueVariants,
        duplicate_records: reconciled.duplicateRecords,
        invalid_records: reconciled.invalidRecords,
        source_fingerprint: sourceFingerprint,
        fingerprint_version: snapshot.fingerprintVersion,
        offset_applied: offset,
        limit_applied: limit ?? null,
        items_processed: slice.length,
        items_upserted: 0,
        items_failed: 0,
        next_offset: hasMore ? nextOffset : null,
        has_more: hasMore,
        next_url_suggested: nextUrlSuggested,
        topLevelKeys,
        firstProductKeys: firstKeys,
        coverage: {
          with_price: withPrice,
          requires_review: requiresReview,
          review_reasons: Object.fromEntries(reviewReasons),
          affected_sku_sample: affectedSkuSample,
          with_stock: withStock,
          with_image: withImage,
          missing_sku: missingSku,
        },
        sample_categorias: Array.from(sampleCategoria),
        note: "dry_run: conciliación única por variante; no se escribió en la base. Soft-delete desactivado.",
      });
    }

    if (mode === "shadow_write") {
      stage = "shadow_candidate";
      if (reconciled.invalidRecords > 0 || uniqueVariants === 0 || offset >= uniqueVariants
          || reconciled.variants.some((variant) => variant.invalidReason || variant.conflictFields.length
            || validateForPromotionalVariantEvidence(variant).length > 0)) {
        return jsonResponse(409, {
          ok: false, stage: "snapshot_validation",
          error_message: "La evidencia de variantes es incompleta o inconsistente",
        });
      }
      const binding = await supabase.rpc("pe_forpromotional_bind_snapshot_v3", {
        p_candidate_id: candidateId,
        p_fingerprint_version: snapshot.fingerprintVersion,
        p_fingerprint: sourceFingerprint,
        p_record_count: reconciled.sourceRecords,
        p_unique_count: uniqueVariants,
        p_duplicate_count: reconciled.duplicateRecords,
        p_offset: offset,
        p_manifest: null,
      });
      if (binding.error) throw new Error("snapshot binding: " + binding.error.message);
      if (binding.data?.complete === true) {
        return jsonResponse(200, {
          ok: true, mode, candidate_id: candidateId, total_received: itemsReceived,
          offset_applied: offset, limit_applied: limit, items_processed: slice.length,
          unique_variants: uniqueVariants, duplicate_records: reconciled.duplicateRecords,
          source_fingerprint: sourceFingerprint, fingerprint_version: snapshot.fingerprintVersion,
          staged: 0, private_staged: 0, exceptions: 0, exception_reasons: {},
          next_offset: hasMore ? nextOffset : null, has_more: hasMore, already_complete: true,
        });
      }
      const snapshotBinding = {
        fingerprint_version: snapshot.fingerprintVersion,
        source_fingerprint: sourceFingerprint,
      };
      let staged = 0;
      let privateStaged = 0;
      let exceptions = 0;
      const exceptionReasons = new Map<string, number>();

      const recordException = async (
        providerSku: string,
        variantKey: string,
        reason: string,
        details: Record<string, unknown>,
      ) => {
        exceptions++;
        exceptionReasons.set(reason, (exceptionReasons.get(reason) ?? 0) + 1);
        const { error } = await supabase
          .from("forpromotional_atomic_exceptions")
          .upsert({
            candidate_id: candidateId,
            ...snapshotBinding,
            provider_sku: providerSku,
            variant_key: variantKey,
            reason,
            details,
          }, { onConflict: "candidate_id,provider_sku,variant_key,reason" });
        if (error) throw new Error(`shadow exception write: ${error.message}`);
      };

      const upsertVariant = async (row: Record<string, unknown>) => {
        const { error } = await supabase
          .from("forpromotional_atomic_variant_shadow")
          .upsert(row, { onConflict: "candidate_id,variant_key" });
        if (error) throw new Error(`variant shadow write: ${error.message}`);
        privateStaged++;
      };

      if (reconciled.invalidRecords > 0 && offset === 0) {
        await recordException("<missing>", "<invalid>", "invalid_api_item", {
          records: reconciled.invalidRecords,
        });
      }

      stage = "shadow_stage";
      for (const variant of slice) {
        const p = variant.item;
        const providerSku = variant.providerSku;
        const variantSku = variant.variantSku;
        let publicationState = "api_only";
        let offerId: string | null = null;
        let scaleId: string | null = null;
        let stockId: string | null = null;
        let productId: string | null = null;

        const variantRow = () => ({
          candidate_id: candidateId,
          ...snapshotBinding,
          variant_key: variant.variantKey,
          provider_sku: providerSku,
          variant_sku: variantSku,
          categories: variant.categories,
          subcategories: variant.subcategories,
          api_occurrences: variant.apiOccurrences,
          unit_cost: variant.unitCost,
          stock_qty: variant.stockQty,
          stock_status: variant.stockQty === null ? null : stockBucket(variant.stockQty),
          commercial_mode: variant.commercialMode,
          source_field: variant.costSource,
          publication_state: publicationState,
          offer_id: offerId,
          scale_id: scaleId,
          stock_id: stockId,
          product_id: productId,
          control_data: {
            variant_evidence: buildForPromotionalVariantEvidence(variant),
            precio: p["precio"] ?? null,
            precio_desc: p["precio_desc"] ?? null,
            opc_promo: p["opc_promo"] ?? null,
            opc_unico: p["opc_unico"] ?? null,
            desc_promo: p["desc_promo"] ?? null,
            categories: variant.categories,
            subcategories: variant.subcategories,
            conflict_fields: variant.conflictFields,
          },
          api_seen_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (variant.conflictFields.length > 0) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "duplicate_variant_conflict", {
            fields: variant.conflictFields,
            occurrences: variant.apiOccurrences,
          });
          await upsertVariant(variantRow());
          continue;
        }
        if (variant.invalidReason || variant.unitCost === null || variant.unitCost <= 0
            || variant.stockQty === null
            || variant.costSource !== "forpromotional.api.precio_desc") {
          publicationState = "invalid";
          await recordException(providerSku, variantSku, variant.invalidReason || "invalid_api_cost_or_stock", {
            source: variant.costSource,
            commercial_mode: variant.commercialMode,
          });
          await upsertVariant(variantRow());
          continue;
        }

        const { data: rawRows, error: rawError } = await supabase
          .from("provider_raw_products")
          .select("id,provider_sku")
          .eq("proveedor_id", proveedor_id)
          .eq("provider_sku", providerSku)
          .limit(2);
        if (rawError) throw new Error(`shadow raw lookup: ${rawError.message}`);
        if ((rawRows ?? []).length > 1) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "raw_product_not_unique", {
            matches: (rawRows ?? []).length,
          });
          await upsertVariant(variantRow());
          continue;
        }
        if ((rawRows ?? []).length === 0) {
          await upsertVariant(variantRow());
          continue;
        }

        const tallaNorm = normalizeForPromotionalKeyPart(p["talla"]);
        const { data: offerRows, error: offerError } = await supabase
          .from("producto_proveedor_ofertas")
          .select("id,activo,variant_sku,color_nombre,modelo,talla")
          .eq("provider_raw_product_id", rawRows![0].id)
          .eq("proveedor_id", proveedor_id)
          .eq("variant_sku", variantSku)
          .eq("color_code", "")
          .eq("talla", tallaNorm)
          .limit(3);
        if (offerError) throw new Error(`shadow offer lookup: ${offerError.message}`);
        if ((offerRows ?? []).length > 1) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "active_offer_not_unique", {
            matches: (offerRows ?? []).length,
          });
          await upsertVariant(variantRow());
          continue;
        }
        if ((offerRows ?? []).length === 0) {
          await upsertVariant(variantRow());
          continue;
        }

        offerId = offerRows![0].id as string;
        const identityMismatch = validateForPromotionalOfferIdentity(
          variant,
          rawRows![0].provider_sku,
          offerRows![0],
        );
        if (identityMismatch.length > 0) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "offer_variant_identity_mismatch", {
            fields: identityMismatch,
            offer_id: offerId,
          });
          await upsertVariant(variantRow());
          continue;
        }

        const { data: scaleRows, error: scaleError } = await supabase
          .from("producto_precio_escalas")
          .select("id,min_qty,max_qty")
          .eq("oferta_id", offerId)
          .eq("proveedor_id", proveedor_id)
          .limit(2);
        if (scaleError) throw new Error(`shadow scale lookup: ${scaleError.message}`);
        if ((scaleRows ?? []).length === 1) scaleId = scaleRows![0].id as string;

        const { data: stockRows, error: stockError } = await supabase
          .from("producto_proveedor_stock")
          .select("id")
          .eq("oferta_id", offerId)
          .eq("proveedor_id", proveedor_id)
          .limit(2);
        if (stockError) throw new Error(`shadow stock lookup: ${stockError.message}`);
        if ((stockRows ?? []).length === 1) stockId = stockRows![0].id as string;

        const { data: mapRows, error: mapError } = await supabase
          .from("producto_b2b_oferta_map")
          .select("producto_b2b_id,provider_code")
          .eq("oferta_id", offerId)
          .eq("provider_code", PROVIDER_CODE)
          .limit(3);
        if (mapError) throw new Error(`shadow mapping lookup: ${mapError.message}`);
        if ((mapRows ?? []).length === 0) {
          publicationState = "unpublished";
          await upsertVariant(variantRow());
          continue;
        }
        if ((mapRows ?? []).length !== 1) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "public_mapping_not_unique", {
            matches: (mapRows ?? []).length,
          });
          await upsertVariant(variantRow());
          continue;
        }
        productId = mapRows![0].producto_b2b_id as string;
        if (offerRows![0].activo !== true
            || (scaleRows ?? []).length !== 1
            || Number(scaleRows![0].min_qty) < 1
            || scaleRows![0].max_qty !== null
            || (stockRows ?? []).length !== 1) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "public_offer_not_atomic_compatible", {
            offer_active: offerRows![0].activo === true,
            scale_matches: (scaleRows ?? []).length,
            stock_matches: (stockRows ?? []).length,
          });
          await upsertVariant(variantRow());
          continue;
        }

        const { data: baseRows, error: baseError } = await supabase
          .from("catalog_price_cache_v2_shadow")
          .select("product_id")
          .eq("generation_id", candidateBaseGenerationId)
          .eq("product_id", productId)
          .limit(2);
        if (baseError) throw new Error(`candidate base lookup: ${baseError.message}`);
        if ((baseRows ?? []).length !== 1) {
          publicationState = "ambiguous";
          await recordException(providerSku, variantSku, "public_product_not_in_base_generation", {
            matches: (baseRows ?? []).length,
          });
          await upsertVariant(variantRow());
          continue;
        }

        publicationState = "publishable";
        const preparedCost = {
            candidate_id: candidateId,
            ...snapshotBinding,
            offer_id: offerId,
            scale_id: scaleRows![0].id,
            stock_id: stockRows![0].id,
            product_id: productId,
            provider_sku: providerSku,
            variant_sku: variantSku,
            unit_cost: variant.unitCost,
            currency: "MXN",
            source_field: variant.costSource,
            factor: 1,
            supplier_moq: scaleRows![0].min_qty,
            stock_qty: variant.stockQty,
            stock_status: stockBucket(variant.stockQty),
            commercial_mode: variant.commercialMode,
            control_data: {
              precio: p["precio"] ?? null,
              precio_desc: p["precio_desc"] ?? null,
              opc_promo: p["opc_promo"] ?? null,
              opc_unico: p["opc_unico"] ?? null,
              desc_promo: p["desc_promo"] ?? null,
            },
            api_seen_at: new Date().toISOString(),
        };
        if (validateForPromotionalPreparedValues(variant, preparedCost).length > 0) {
          throw new Error("El costo preparado no corresponde a la variante");
        }
        await upsertVariant(variantRow());
        const { error: stageError } = await supabase
          .from("forpromotional_atomic_cost_shadow")
          .upsert(preparedCost, { onConflict: "candidate_id,offer_id" });
        if (stageError) throw new Error(`shadow cost write: ${stageError.message}`);
        staged++;
      }

      if (!hasMore) {
        const completion = await supabase.rpc("pe_forpromotional_complete_source_v1", {
          p_candidate_id: candidateId,
          p_fingerprint: sourceFingerprint,
        });
        if (completion.error) throw new Error("snapshot completion: " + completion.error.message);
      }

      return jsonResponse(200, {
        ok: exceptions === 0,
        mode,
        candidate_id: candidateId,
        total_received: itemsReceived,
        offset_applied: offset,
        limit_applied: pageLimit,
        items_processed: slice.length,
        unique_variants: uniqueVariants,
        duplicate_records: reconciled.duplicateRecords,
        source_fingerprint: sourceFingerprint,
        fingerprint_version: snapshot.fingerprintVersion,
        staged,
        private_staged: privateStaged,
        exceptions,
        exception_reasons: Object.fromEntries(exceptionReasons),
        next_offset: hasMore ? nextOffset : null,
        has_more: hasMore,
        public_writes: 0,
        note: "shadow_write solo escribe tablas de candidato; no modifica costos, stock ni precios públicos",
      });
    }

    // Los modos productivos live quedan deliberadamente fuera de v2. Toda
    // escritura nueva debe pasar por shadow_write y publicación atómica.
    return jsonResponse(400, {
      ok: false,
      mode,
      stage: "params",
      error_message: "Modo no permitido en v2; use dry_run o shadow_write",
    });

  } catch (e) {
    if (e instanceof ProviderResponseError) {
      return jsonResponse(e.status, { ok: false, stage, provider: PROVIDER_CODE, error_message: e.message });
    }
    console.log("fatal", { stage, error: e instanceof Error ? e.message : "unknown" });
    return jsonResponse(500, {
      ok: false,
      stage,
      error_message: e instanceof Error ? e.message : "error desconocido",
    });
  }
});
