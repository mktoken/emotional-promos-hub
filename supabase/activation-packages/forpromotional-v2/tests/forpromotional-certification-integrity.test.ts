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

  it("keeps V3 hashes identical to the reference encoding at the real volume", async () => {
    // Reference: the original code point comparison and an independent digest.
    const byCodePoint = (left: string, right: string) => {
      const a = Array.from(left, (part) => part.codePointAt(0)!);
      const b = Array.from(right, (part) => part.codePointAt(0)!);
      for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
      return a.length - b.length;
    };
    const reference = (value: unknown): string => {
      if (Array.isArray(value)) return "[" + value.map(reference).join(",") + "]";
      if (value === null || typeof value !== "object") return canonicalForPromotionalJson(value);
      const object = value as Record<string, unknown>;
      return "{" + Object.keys(object).sort(byCodePoint).map((key) =>
        JSON.stringify(key) + ":" + reference(object[key])).join(",") + "}";
    };
    const unique = Array.from({ length: 4_083 }, (_, index) => {
      const item: Record<string, unknown> = {
        id_articulo: "ART " + (index % 1_400), id_artd: "D" + index, modelo: "MODELO " + (index % 1_400),
        color: "AZUL", talla: index % 9 === 0 ? "M" : "", categoria: "BOLÍGRAFOS",
        precio: "120.50", precio_desc: (75 + (index % 500) * 0.27).toFixed(2),
        opc_promo: "N", opc_unico: "N", inventario: String(100 + index),
        images: [{ url_imagen: "https://example.invalid/" + index + ".jpg", orden: 1e-7 }],
        "😀": index, "\uE000": "privado", "\uFFFDz": 1e21, "ñandú": null, Z: true, a: "áé😀",
      };
      return index % 2 ? Object.fromEntries(Object.entries(item).reverse()) : item;
    });
    const repeated = unique.slice(0, 167).map((item) => ({ ...item, categoria: "OFICINA" }));
    const result = reconcileForPromotionalItems([...unique, ...repeated]);
    expect([result.sourceRecords, result.uniqueVariants, result.duplicateRecords, result.invalidRecords])
      .toEqual([4_250, 4_083, 167, 0]);
    const snapshot = await buildForPromotionalSnapshot(result);
    const expected = result.variants.map((variant) => ({
      variant_key: variant.variantKey,
      variant_hash: hash("forpromotional-variant-v3:" + JSON.stringify(variant.variantKey) + ":"
        + variant.sourceItems.map((item) => hash(reference(item))).sort().join("")),
      api_occurrences: variant.apiOccurrences,
    }));
    expect(snapshot.variants).toEqual(expected);
    expect(snapshot.fingerprint).toBe(hash(
      "forpromotional-snapshot-v3:" + expected.map((row) => row.variant_hash).sort().join(""),
    ));
    // Value produced by the implementation before the CPU correction.
    expect(snapshot.fingerprint).toBe("22a4d228ca85daff4dec48d8136920b6abb89ca84b12f7bbb3f674a91c4d010f");
    expect(await buildForPromotionalSnapshot(reconcileForPromotionalItems([...repeated, ...unique].reverse())))
      .toEqual(snapshot);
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
