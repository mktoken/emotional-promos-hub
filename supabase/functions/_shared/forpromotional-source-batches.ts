import type { SourceCapture } from "./forpromotional-source-page.ts";

export const FORPROMOTIONAL_CAPTURE_BATCH_VARIANTS = 200;

type Invoke = (name: string, params: Record<string, unknown>) => Promise<unknown>;

function confirmed(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)
      || (value as Record<string, unknown>).ok !== true) {
    throw new Error("source capture batch not confirmed");
  }
  return value as Record<string, unknown>;
}

/** Each RPC verifies one bounded group against the complete, immutable V3 manifest. */
export async function captureForPromotionalInBatches(
  source: SourceCapture, candidateId: string, claimId: string, invoke: Invoke,
): Promise<void> {
  if (!/^[0-9a-f]{64}$/.test(source.fingerprint) || source.manifest.length === 0) {
    throw new Error("invalid source capture manifest");
  }
  let count = 0;
  for (const entry of source.manifest) {
    if (!Number.isSafeInteger(entry.api_occurrences) || entry.api_occurrences < 1) {
      throw new Error("invalid source capture occurrences");
    }
    count += entry.api_occurrences;
  }
  if (!Number.isSafeInteger(count) || count !== source.records.length) {
    throw new Error("source capture record count mismatch");
  }
  const base = {
    p_candidate_id: candidateId, p_claim_id: claimId, p_fingerprint: source.fingerprint,
  };
  const session = confirmed(await invoke("pe_forpromotional_capture_begin_v2", {
    ...base, p_record_count: count, p_manifest: source.manifest,
  }));
  if (typeof session.finalized !== "boolean") throw new Error("invalid source capture session");
  if (session.finalized) return;

  let recordOffset = 0;
  for (let offset = 0; offset < source.manifest.length; offset += FORPROMOTIONAL_CAPTURE_BATCH_VARIANTS) {
    const entries = source.manifest.slice(offset, offset + FORPROMOTIONAL_CAPTURE_BATCH_VARIANTS);
    const batchCount = entries.reduce((sum, entry) => sum + entry.api_occurrences, 0);
    const records = source.records.slice(recordOffset, recordOffset + batchCount);
    confirmed(await invoke("pe_forpromotional_capture_batch_v2", {
      ...base, p_offset: offset, p_records: records,
    }));
    recordOffset += batchCount;
  }
  confirmed(await invoke("pe_forpromotional_capture_finalize_v2", base));
}
