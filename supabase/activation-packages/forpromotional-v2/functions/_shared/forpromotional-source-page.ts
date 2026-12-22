// Private, candidate-bound source pages. The database verifies the raw records
// against the V3 manifest before it makes any page available.
export type SourceCapture = {
  fingerprint: string;
  records: unknown[];
  manifest: Array<{ variant_key: string; variant_hash: string; api_occurrences: number }>;
};

export type SourcePage = {
  fingerprintVersion: 3;
  fingerprint: string;
  recordCount: number;
  uniqueCount: number;
  duplicateCount: number;
  pageVariantCount: number;
  complete: boolean;
  records: unknown[];
};

type Loader = {
  offset: number;
  limit: number;
  read: () => Promise<unknown>;
  claim: () => Promise<string | null>;
  capture: (source: SourceCapture, claimId: string) => Promise<void>;
  fetchSource: () => Promise<SourceCapture>;
};

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseForPromotionalSourcePage(
  value: unknown, offset: number, limit: number,
): SourcePage {
  const page = object(value);
  if (!integer(offset) || !integer(limit) || limit < 1 || limit > 5000
      || page.found !== true || page.fingerprint_version !== 3
      || typeof page.source_fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(page.source_fingerprint)
      || !integer(page.record_count) || !integer(page.unique_count) || !integer(page.duplicate_count)
      || page.unique_count < 1 || page.record_count !== page.unique_count + page.duplicate_count
      || offset >= page.unique_count || typeof page.complete !== "boolean"
      || !integer(page.page_variant_count)
      || page.page_variant_count !== Math.min(limit, page.unique_count - offset)
      || !Array.isArray(page.records)
      || (page.complete ? page.records.length !== 0 : page.records.length < page.page_variant_count)) {
    throw new Error("invalid private source page");
  }
  return {
    fingerprintVersion: 3, fingerprint: page.source_fingerprint,
    recordCount: page.record_count, uniqueCount: page.unique_count,
    duplicateCount: page.duplicate_count, pageVariantCount: page.page_variant_count,
    complete: page.complete, records: page.records,
  };
}

export async function loadForPromotionalSourcePage(loader: Loader): Promise<SourcePage> {
  if (!integer(loader.offset) || !integer(loader.limit) || loader.limit < 1 || loader.limit > 5000) {
    throw new Error("invalid source pagination");
  }
  let result = object(await loader.read());
  if (result.found === false) {
    if (loader.offset !== 0) throw new Error("source snapshot missing for subsequent page");
    const claimId = await loader.claim();
    if (claimId === null) {
      // Another request may have completed capture after our first read.
      result = object(await loader.read());
      if (result.found !== true) throw new Error("source capture already in progress");
    } else {
      const source = await loader.fetchSource();
      await loader.capture(source, claimId);
      result = object(await loader.read());
    }
  }
  return parseForPromotionalSourcePage(result, loader.offset, loader.limit);
}
