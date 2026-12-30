// Private, resumable CDO progress. No provider data or plaintext tokens are stored.
export type CdoCursor = { page: number; offer: number; cycle: number };
export type CdoProgress = {
  version: 1; limit: 100; phase: "scan" | "apply"; scanPage: number;
  checkpoint: string | null; snapshot: string | null; cursor: CdoCursor; pending: boolean; retryAfter: number | null;
};
type Database = { from: (table: string) => any };
export type CdoStored = { revision: number; progress: CdoProgress };
const CDO_SCAN_RETRY_DELAY_MS = 60 * 60 * 1000;
const MAX_CIPHER_CHARS = 3_000_000;
const MAX_TOKEN_CHARS = 2_000_000;
const enc = new TextEncoder();
function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error("invalid checkpoint");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}
function validCursor(c: CdoCursor) {
  return c && Number.isSafeInteger(c.page) && c.page >= 1
    && Number.isSafeInteger(c.offer) && c.offer >= 0 && Number.isSafeInteger(c.cycle) && c.cycle >= 0;
}
function token(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= MAX_TOKEN_CHARS;
}
export function initialCdoProgress(cursor: CdoCursor): CdoProgress {
  if (!validCursor(cursor) || cursor.page !== 1 || cursor.offer !== 0) {
    throw new Error("CDO requiere reconciliar el cursor existente antes de iniciar");
  }
  return { version: 1, limit: 100, phase: "scan", scanPage: 1, checkpoint: null,
    snapshot: null, cursor: { ...cursor }, pending: false, retryAfter: null };
}
export function assertCdoCursor(progress: CdoProgress, cursor: CdoCursor) {
  if (progress.pending || !validCursor(cursor) || !validCursor(progress.cursor)
    || progress.cursor.page !== cursor.page || progress.cursor.offer !== cursor.offer
    || progress.cursor.cycle !== cursor.cycle) throw new Error("CDO requiere reconciliación del checkpoint y cursor");
}
export function isCdoScanWaiting(progress: CdoProgress, now = Date.now()) {
  return progress.retryAfter !== null && now < progress.retryAfter;
}
// A rejected read-only scan can start over. Never reset a pending or applying write.
export function restartRejectedCdoScan(progress: CdoProgress, response: Record<string, unknown>, now = Date.now()) {
  const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
  if (progress.pending || progress.phase !== "scan" || progress.cursor.page !== 1 || progress.cursor.offer !== 0
    || response.ok !== true || response.mode !== "preflight" || response.page !== progress.scanPage
    || response.complete !== true || response.can_apply !== false || response.checkpoint !== null
    || response.snapshot !== null || response.next_page !== null || !count(response.review_groups)
    || !count(response.offer_records) || (response.review_groups === 0 && response.offer_records !== 0)
    || !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(now + CDO_SCAN_RETRY_DELAY_MS)) {
    throw new Error("invalid rejected CDO preflight");
  }
  const sample = Array.isArray(response.review_sample) ? response.review_sample.slice(0, 20) : [];
  const reviewSample = sample.flatMap((x: any) => {
    if (!x || !Number.isSafeInteger(x.first_page) || x.first_page < 1 || x.first_page > 100
      || !Number.isSafeInteger(x.other_page) || x.other_page < 1 || x.other_page > 100
      || !Number.isSafeInteger(x.first_offer_offset) || x.first_offer_offset < 0 || x.first_offer_offset >= 5000
      || !Number.isSafeInteger(x.other_offer_offset) || x.other_offer_offset < 0 || x.other_offer_offset >= 5000
      || !["missing_cost", "conflicting_record"].includes(x.reason)) return [];
    return [{ first_page: x.first_page, first_offer_offset: x.first_offer_offset,
      other_page: x.other_page, other_offer_offset: x.other_offer_offset, reason: x.reason }];
  });
  const retryAfter = now + CDO_SCAN_RETRY_DELAY_MS;
  return { progress: { ...progress, scanPage: 1, checkpoint: null, snapshot: null, retryAfter },
    evidence: { mode: "preflight", page: progress.scanPage, complete: true, can_apply: false,
      review_groups: response.review_groups, offer_records: response.offer_records,
      review_sample: reviewSample, retry_after: new Date(retryAfter).toISOString() } };
}
export function acceptCdoScan(progress: CdoProgress, response: Record<string, unknown>): CdoProgress {
  if (progress.pending || progress.phase !== "scan" || isCdoScanWaiting(progress) || response.ok !== true
    || response.page !== progress.scanPage || response.mode !== "preflight") throw new Error("invalid CDO preflight");
  if (response.complete === true) {
    if (response.can_apply !== true || !token(response.snapshot)) throw new Error("CDO requiere revisión de conflictos");
    return { ...progress, phase: "apply", checkpoint: null, snapshot: response.snapshot, retryAfter: null };
  }
  if (response.complete !== false || response.next_page !== progress.scanPage + 1 || !token(response.checkpoint)) {
    throw new Error("invalid CDO preflight continuation");
  }
  return { ...progress, scanPage: progress.scanPage + 1, checkpoint: response.checkpoint, retryAfter: null };
}
// Reject ambiguous success responses before advancing a durable cursor.
export function validateCdoApplyResponse(response: Record<string, unknown> | null, cursor: CdoCursor) {
  const r = response;
  if (!r || r.ok !== true || r.mode !== "full" || r.provider !== "cdo_mx" || r.env !== "mx"
    || r.status !== "ok" || r.page !== cursor.page || r.limit !== 100
    || r.offer_offset_applied !== cursor.offer || r.offer_limit_applied !== 500
    || !Number.isSafeInteger(r.total_offers_detected) || (r.total_offers_detected as number) < cursor.offer
    || r.items_failed !== 0 || r.duplicate_records_review !== 0
    || typeof r.has_more_offers !== "boolean" || typeof r.has_more_pages !== "boolean") {
    throw new Error("respuesta de escritura CDO incompleta");
  }
  const total = r.total_offers_detected as number;
  const moreOffers = cursor.offer + 500 < total;
  if (r.items_processed !== Math.min(500, total - cursor.offer)
    || r.has_more_offers !== moreOffers || r.next_offer_offset !== (moreOffers ? cursor.offer + 500 : null)
    || r.next_page !== (r.has_more_pages ? cursor.page + 1 : null)) {
    throw new Error("paginación de escritura CDO inconsistente");
  }
}
export function nextCdoProgress(progress: CdoProgress, cursor: CdoCursor, completed: boolean): CdoProgress {
  if (progress.phase !== "apply" || !token(progress.snapshot) || !validCursor(cursor)) throw new Error("invalid CDO progress");
  return completed ? initialCdoProgress(cursor) : { ...progress, cursor: { ...cursor }, pending: false };
}

export async function createCdoProgressStore(db: Database, secret: string) {
  if (!secret) throw new Error("missing checkpoint key");
  const material = await crypto.subtle.digest("SHA-256", enc.encode("cdo-refresh-storage-v1\0" + secret));
  const key = await crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"]);
  const aad = (revision: number) => enc.encode("cdo-refresh-storage-v1|cdo_mx|" + revision);
  async function seal(progress: CdoProgress, revision: number) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(revision) },
      key, enc.encode(JSON.stringify(progress)));
    const value = b64(iv) + "." + b64(new Uint8Array(bytes));
    if (value.length > MAX_CIPHER_CHARS) throw new Error("checkpoint too large");
    return value;
  }
  async function unseal(value: unknown, revision: number): Promise<CdoProgress> {
    if (typeof value !== "string" || value.length > MAX_CIPHER_CHARS) throw new Error("invalid checkpoint");
    const parts = value.split(".");
    if (parts.length !== 2) throw new Error("invalid checkpoint");
    const iv = unb64(parts[0]);
    if (iv.length !== 12) throw new Error("invalid checkpoint");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad(revision) }, key, unb64(parts[1]));
    const p = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)) as CdoProgress;
    // Older v1 checkpoints did not include retryAfter.
    p.retryAfter ??= null;
    if ((p.retryAfter !== null && (!Number.isSafeInteger(p.retryAfter) || p.retryAfter < 0
      || p.phase !== "scan" || p.scanPage !== 1 || p.pending || p.cursor?.page !== 1 || p.cursor?.offer !== 0))
      || p.version !== 1 || p.limit !== 100 || !validCursor(p.cursor)
      || !Number.isSafeInteger(p.scanPage) || p.scanPage < 1 || p.scanPage > 100
      || typeof p.pending !== "boolean" || !["scan", "apply"].includes(p.phase)
      || (p.phase === "scan" && (p.snapshot !== null || (p.scanPage === 1 ? p.checkpoint !== null : !token(p.checkpoint))))
      || (p.phase === "apply" && (!token(p.snapshot) || p.checkpoint !== null))) throw new Error("invalid checkpoint");
    return p;
  }
  const table = () => db.from("cdo_refresh_checkpoints");
  async function load(cursor: CdoCursor): Promise<CdoStored> {
    const { data, error } = await table().select("revision,ciphertext").eq("provider", "cdo_mx").maybeSingle();
    if (error) throw new Error("CDO checkpoint read failed");
    if (!data) {
      const progress = initialCdoProgress(cursor);
      const ciphertext = await seal(progress, 1);
      const inserted = await table().insert({ provider: "cdo_mx", revision: 1, ciphertext }).select("revision").single();
      if (inserted.error || inserted.data?.revision !== 1) throw new Error("CDO checkpoint initialization failed");
      return { revision: 1, progress };
    }
    if (!Number.isSafeInteger(data.revision) || data.revision < 1) throw new Error("invalid checkpoint revision");
    const progress = await unseal(data.ciphertext, data.revision);
    assertCdoCursor(progress, cursor);
    return { revision: data.revision, progress };
  }
  async function save(previous: CdoStored, progress: CdoProgress): Promise<CdoStored> {
    const revision = previous.revision + 1;
    if (!Number.isSafeInteger(revision)) throw new Error("checkpoint revision overflow");
    const ciphertext = await seal(progress, revision);
    const { data, error } = await table().update({ revision, ciphertext, updated_at: new Date().toISOString() })
      .eq("provider", "cdo_mx").eq("revision", previous.revision).select("revision").maybeSingle();
    if (error || data?.revision !== revision) throw new Error("CDO checkpoint update conflict");
    return { revision, progress };
  }
  return { load, save };
}
