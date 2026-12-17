import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildForPromotionalSnapshot,
  buildForPromotionalVariantEvidence,
  canonicalForPromotionalJson,
  FORPROMOTIONAL_FINGERPRINT_VERSION,
  matchesForPromotionalSnapshotBinding,
  reconcileForPromotionalItems,
  validateForPromotionalPreparedValues,
  validateForPromotionalVariantEvidence,
} from "../functions/_shared/forpromotional-reconciliation.ts";

const raw = (color: string, stock: number, cost = 66) => ({
  id_articulo: "TEST 01", id_artd: "01-" + color, modelo: "MODELO",
  color, talla: "", precio: 88, precio_desc: cost,
  opc_promo: "N", opc_unico: "N", inventario: stock,
});
const reconcile = (...items: ReturnType<typeof raw>[]) => reconcileForPromotionalItems(items);
const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

describe("ForPromotional certification integrity", () => {
  it("uses a stable, versioned canonical encoding and a manifest of raw records", async () => {
    expect(canonicalForPromotionalJson({ "😀": 1, "\uE000": 1e-7, a: 1e21 }))
      .toBe('{"a":1000000000000000000000,"' + "\uE000" + '":0.0000001,"😀":1}');
    expect(() => canonicalForPromotionalJson("\u0000")).toThrow();
    const item = raw("AZUL", 80);
    const result = reconcile(item, item);
    const snapshot = await buildForPromotionalSnapshot(result);
    const key = result.variants[0].variantKey;
    const rawHash = hash(canonicalForPromotionalJson(item));
    const variantHash = hash("forpromotional-variant-v3:" + JSON.stringify(key) + ":" + rawHash + rawHash);
    expect(snapshot.fingerprintVersion).toBe(FORPROMOTIONAL_FINGERPRINT_VERSION);
    expect(snapshot.variants).toEqual([{ variant_key: key, variant_hash: variantHash, api_occurrences: 2 }]);
    expect(snapshot.fingerprint).toBe(hash("forpromotional-snapshot-v3:" + variantHash));
  });

  it("rejects mixed pages and accepts a valid retry even if records arrive reordered", async () => {
    const blue = raw("AZUL", 80);
    const black = raw("NEGRO", 100);
    const first = await buildForPromotionalSnapshot(reconcile(blue, black));
    const retry = await buildForPromotionalSnapshot(reconcile(black, blue));
    const changed = await buildForPromotionalSnapshot(reconcile(blue, { ...black, inventario: 99 }));
    const binding = {
      candidateId: "candidate-a", fingerprintVersion: first.fingerprintVersion,
      fingerprint: first.fingerprint, recordCount: 2, uniqueCount: 2, duplicateCount: 0,
    };
    expect(matchesForPromotionalSnapshotBinding(binding, { ...binding, fingerprint: retry.fingerprint })).toBe(true);
    for (const patch of [
      { candidateId: "candidate-b" }, { fingerprintVersion: 2 },
      { fingerprint: changed.fingerprint }, { recordCount: 3, duplicateCount: 1 },
    ]) {
      expect(matchesForPromotionalSnapshotBinding(binding, { ...binding, ...patch })).toBe(false);
    }
    expect(matchesForPromotionalSnapshotBinding({ ...binding, fingerprintVersion: 2 }, binding)).toBe(false);
  });

  it("requires complete raw evidence and rejects identity, cost and stock discrepancies", () => {
    const item = raw("AZUL", 80);
    const variant = reconcile(item).variants[0];
    const proof = buildForPromotionalVariantEvidence(variant);
    expect(validateForPromotionalVariantEvidence(variant, proof)).toEqual([]);
    expect(validateForPromotionalVariantEvidence(variant, null)).toContain("variant_evidence");
    expect(validateForPromotionalVariantEvidence(variant, { ...proof, raw_records: [] })).toContain("variant_evidence");
    expect(validateForPromotionalVariantEvidence(variant, {
      ...proof, raw_records: [{ ...item, color: "NEGRO", precio_desc: 67, inventario: 79 }],
    })).toEqual(expect.arrayContaining(["source_identity", "unit_cost", "stock_qty"]));
    const prepared = {
      provider_sku: variant.providerSku, variant_sku: variant.variantSku,
      unit_cost: variant.unitCost, stock_qty: 80, stock_status: "disponible",
      source_field: variant.costSource, commercial_mode: variant.commercialMode,
    };
    expect(validateForPromotionalPreparedValues(variant, prepared)).toEqual([]);
    expect(validateForPromotionalPreparedValues(variant, { ...prepared, unit_cost: 67, stock_qty: 79 }))
      .toEqual(expect.arrayContaining(["unit_cost", "stock_qty"]));
  });

  it("keeps the SQL proposal and writer guards connected", () => {
    const sql = readFileSync(new URL("../22_forpromotional_certification_integrity_v3.sql", import.meta.url), "utf8");
    const sync = readFileSync(new URL("../functions/sync-forpromotional-products-v2/index.ts", import.meta.url), "utf8");
    expect(sql).toContain("pe_forpromotional_bind_snapshot_v3");
    expect(sql).toContain("pe_forpromotional_assert_candidate_v3(OLD.id)");
    expect(sql).toContain("raw variant evidence does not match snapshot manifest");
    expect(sql).toContain("prepared cost does not match variant evidence");
    expect(sql).toContain("snapshot retry differs from the stored row");
    expect(sql).toContain("RETURN NULL;");
    expect(sync).toContain('rpc("pe_forpromotional_bind_snapshot_v3"');
    expect(sync).toContain('rpc("pe_forpromotional_complete_source_v1"');
    const daily = readFileSync(new URL("../25_forpromotional_daily_source_snapshot.sql", import.meta.url), "utf8");
    expect(daily).toContain("public.pe_forpromotional_bind_snapshot_v3(");
    expect(daily).toContain("public.pe_forpromotional_complete_snapshot_v3(");
  });
});
