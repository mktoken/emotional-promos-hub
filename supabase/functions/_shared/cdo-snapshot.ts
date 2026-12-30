import type { ProviderDuplicateDescriptor, ProviderDuplicateDecision } from "./provider-duplicate-plan.ts";

// Compare equivalent prices while preserving the original field in the write payload.
export function cdoComparableCost(price: { unit_cost: number; source: string } | null): string | null {
  if (!price || !Number.isFinite(price.unit_cost) || price.unit_cost <= 0) return null;
  const match = /^(variant|product)\.(net_price|list_price)$/.exec(price.source);
  return match ? JSON.stringify([price.unit_cost, match[2]]) : null;
}

// A bounded, authenticated preflight. Tokens carry keyed hashes only.
const VERSION = 2;
const MAX_PAGES = 100;
const MAX_GROUPS = 12000;
const MAX_TOKEN_CHARS = 2_000_000;
const MAX_PAGE_BYTES = 4 * 1024 * 1024;
export const CDO_MAX_PAGE_OFFERS = 5000;
const encoder = new TextEncoder();
type Entry = { page: number; index: number; signature: string; valid: boolean; review: boolean;
  conflictAt?: { page: number; index: number; reason: "missing_cost" | "conflicting_record" } };
export type CdoPagination = {
  current_page: number; prev_page: number | null; next_page: number | null;
  total_pages: number; total_count: number;
};
export type CdoSnapshot = {
  version: 2; env: string; limit: number; pages: string[];
  totalPages: number | null; totalCount: number | null;
  groups: Record<string, Entry>; records: number; conflicts: number; complete: boolean;
};

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unbase64url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid encoding");
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
  }
  const result = JSON.stringify(value);
  if (result === undefined) throw new Error("invalid JSON value");
  return result;
}

export async function createCdoSnapshotCodec(secret: string) {
  if (!secret) throw new Error("missing signing key");
  // Derive a purpose-specific key from the existing server-only credential.
  const root = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", root, encoder.encode("cdo-snapshot-key-v2"));
  const key = await crypto.subtle.importKey("raw", derived,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  async function hash(kind: string, value: string) {
    const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(kind + "\0" + value));
    return base64url(new Uint8Array(bytes));
  }
  async function pageHash(list: unknown[], pagination: CdoPagination) {
    const text = canonical([list, pagination]);
    if (encoder.encode(text).byteLength > MAX_PAGE_BYTES) throw new Error("page too large");
    return await hash("page", text);
  }
  async function describe(d: ProviderDuplicateDescriptor) {
    if (!d.key || !d.identity) throw new Error("missing identity");
    const [id, signature] = await Promise.all([
      hash("identity", d.key), hash("record", JSON.stringify([d.identity, d.cost, d.stock ?? null])),
    ]);
    return { id, signature, valid: d.cost !== null };
  }
  function start(env: string, limit: number): CdoSnapshot {
    if (!["mx", "test"].includes(env) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("invalid scope");
    }
    return { version: VERSION, env, limit, pages: [], totalPages: null, totalCount: null,
      groups: {}, records: 0, conflicts: 0, complete: false };
  }
  async function advance(state: CdoSnapshot, page: number, list: unknown[],
    descriptors: ProviderDuplicateDescriptor[], pagination: CdoPagination) {
    if (state.complete || page !== state.pages.length + 1 || page > MAX_PAGES
      || pagination.current_page !== page || pagination.total_pages > MAX_PAGES
      || (state.totalPages !== null && state.totalPages !== pagination.total_pages)
      || (state.totalCount !== null && state.totalCount !== pagination.total_count)
      || list.length > state.limit || descriptors.length > CDO_MAX_PAGE_OFFERS) {
      throw new Error("invalid page sequence or capacity");
    }
    const fingerprint = await pageHash(list, pagination);
    const described = await Promise.all(descriptors.map(describe));
    const groups = { ...state.groups };
    let count = Object.keys(groups).length;
    let conflicts = state.conflicts;
    for (let i = 0; i < described.length; i++) {
      const d = described[i];
      // An unpriced occurrence is excluded before comparing eligible records.
      if (!d.valid) continue;
      const existing = groups[d.id];
      if (!existing) {
        if (++count > MAX_GROUPS) throw new Error("catalog too large");
        groups[d.id] = { page, index: i, signature: d.signature, valid: d.valid, review: false };
      } else if (!existing.review && (!existing.valid || !d.valid || existing.signature !== d.signature)) {
        groups[d.id] = { ...existing, review: true, conflictAt: {
          page, index: i, reason: !existing.valid || !d.valid ? "missing_cost" : "conflicting_record",
        } };
        conflicts++;
      }
    }
    return { ...state, pages: [...state.pages, fingerprint], groups,
      totalPages: pagination.total_pages, totalCount: pagination.total_count,
      records: state.records + described.filter(d => d.valid).length, conflicts, complete: pagination.next_page === null };
  }
  async function seal(state: CdoSnapshot) {
    const payload = base64url(encoder.encode(JSON.stringify(state)));
    if (payload.length + 45 > MAX_TOKEN_CHARS) throw new Error("snapshot too large");
    return payload + "." + await hash("token", payload);
  }
  async function open(token: unknown): Promise<CdoSnapshot> {
    if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) throw new Error("invalid token");
    const parts = token.split(".");
    if (parts.length !== 2) throw new Error("invalid token");
    const signature = unbase64url(parts[1]);
    if (!await crypto.subtle.verify("HMAC", key, signature, encoder.encode("token\0" + parts[0]))) {
      throw new Error("invalid signature");
    }
    const state = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(unbase64url(parts[0]))) as CdoSnapshot;
    if (state.version !== VERSION || !["mx", "test"].includes(state.env)
      || !Number.isInteger(state.limit) || state.limit < 1 || state.limit > 100
      || !Array.isArray(state.pages) || state.pages.length > MAX_PAGES
      || (state.totalPages !== null && (!Number.isSafeInteger(state.totalPages) || state.totalPages < 0 || state.totalPages > MAX_PAGES))
      || (state.totalCount !== null && (!Number.isSafeInteger(state.totalCount) || state.totalCount < 0))
      || !state.groups || Object.keys(state.groups).length > MAX_GROUPS
      || typeof state.complete !== "boolean" || !Number.isSafeInteger(state.conflicts)
      || !Number.isSafeInteger(state.records)) throw new Error("invalid state");
    return state;
  }
  async function plan(state: CdoSnapshot, page: number, list: unknown[],
    descriptors: ProviderDuplicateDescriptor[], pagination: CdoPagination): Promise<ProviderDuplicateDecision[]> {
    if (!state.complete || state.conflicts !== 0 || page < 1 || page > state.pages.length
      || state.totalPages !== pagination.total_pages || state.totalCount !== pagination.total_count
      || descriptors.length > CDO_MAX_PAGE_OFFERS || state.pages[page - 1] !== await pageHash(list, pagination)) throw new Error("snapshot mismatch");
    const described = await Promise.all(descriptors.map(describe));
    return described.map((d, i) => {
      if (!d.valid) return { state: "skip", reason: "missing_cost" };
      const entry = state.groups[d.id];
      if (!entry || entry.review || entry.signature !== d.signature) throw new Error("record mismatch");
      return { state: entry.page === page && entry.index === i ? "keep" : "duplicate" };
    });
  }
  function reviewSample(state: CdoSnapshot) {
    return Object.values(state.groups).filter(entry => entry.review && entry.conflictAt).slice(0, 20)
      .map(entry => ({
        first_page: entry.page, first_offer_offset: entry.index,
        other_page: entry.conflictAt!.page, other_offer_offset: entry.conflictAt!.index,
        reason: entry.conflictAt!.reason,
      }));
  }
  return { start, advance, seal, open, plan, reviewSample };
}

export async function readCdoSnapshotBody(req: Request): Promise<Record<string, unknown>> {
  const text = await readLimitedText(req, MAX_TOKEN_CHARS + 1024);
  const body = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid body");
  return body;
}

async function readLimitedText(response: Pick<Response, "headers" | "body">, limit: number): Promise<string> {
  const declared = response.headers.get("content-length");
  if (declared && Number(declared) > limit) throw new Error("body too large");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  const parts: string[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("body too large");
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join("");
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function readCdoProviderText(response: Response): Promise<string> {
  return await readLimitedText(response, MAX_PAGE_BYTES);
}

export function readCdoPagination(payload: unknown, page: number, limit: number): CdoPagination {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid response");
  const root = payload as Record<string, unknown>;
  const meta = root.meta as Record<string, unknown> | null;
  const raw = meta?.pagination as Record<string, unknown> | null;
  if (!Array.isArray(root.products) || !raw || typeof raw !== "object" || Array.isArray(raw)
    || !Number.isInteger(limit) || limit < 1 || limit > 100
    || !Number.isSafeInteger(page) || page < 1) throw new Error("missing pagination");
  const current = raw.current_page, previous = raw.prev_page, next = raw.next_page;
  const pages = raw.total_pages, count = raw.total_count;
  if (current !== page || !Number.isSafeInteger(pages) || !Number.isSafeInteger(count)
    || (pages as number) < 0 || (count as number) < 0) throw new Error("invalid pagination");
  const totalPages = pages as number, totalCount = count as number;
  const expectedPages = Math.ceil(totalCount / limit);
  if (totalCount === 0) {
    if (page !== 1 || (totalPages !== 0 && totalPages !== 1) || previous !== null
      || next !== null || root.products.length !== 0) throw new Error("invalid empty catalog");
  } else {
    const expectedLength = Math.min(limit, totalCount - (page - 1) * limit);
    if (totalPages !== expectedPages || page > totalPages || expectedLength < 1
      || root.products.length !== expectedLength || previous !== (page === 1 ? null : page - 1)
      || next !== (page === totalPages ? null : page + 1)) throw new Error("inconsistent pagination");
  }
  return { current_page: page, prev_page: previous as number | null, next_page: next as number | null,
    total_pages: totalPages, total_count: totalCount };
}
