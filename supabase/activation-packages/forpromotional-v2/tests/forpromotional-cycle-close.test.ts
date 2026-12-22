import { describe, expect, it, vi } from "vitest";
import {
  closeFailedCycle, failCandidate, finishRun, type CycleDb,
} from "../../../functions/run-forpromotional-atomic-cycle-v1/cycle-close";

type Reply = { data: unknown; error: { message: string } | null };
const ok = (data: unknown): Reply => ({ data, error: null });
const error = (message: string): Reply => ({ data: null, error: { message } });
const row = (status: string) => ({
  id: "candidate", cycle_run_id: "run", status, validation_report: { evidence: "retained" },
});
const receipt = (status: string) => ({ ok: true, run_id: "run", status });

function fixture(reads: Array<Reply | Error>, updates: Array<Reply | Error>, finishes: Array<Reply | Error>) {
  const writes: Array<{ values: unknown; filters: Array<[string, unknown]> }> = [];
  const rpc = vi.fn(async () => {
    const next = finishes.shift();
    if (!next) throw new Error("unexpected finish");
    if (next instanceof Error) throw next;
    return next;
  });
  const from = vi.fn(() => {
    const make = (kind: "read" | "update", values?: unknown) => {
      const filters: Array<[string, unknown]> = [];
      const query = {
        eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
        select: () => query,
        maybeSingle: async () => {
          if (kind === "update") writes.push({ values, filters });
          const next = (kind === "read" ? reads : updates).shift();
          if (!next) throw new Error("unexpected " + kind);
          if (next instanceof Error) throw next;
          return next;
        },
      };
      return query;
    };
    return { select: () => make("read"), update: (values: unknown) => make("update", values) };
  });
  return { db: { from, rpc } as unknown as CycleDb, from, rpc, writes };
}

const input = {
  beginAttempted: true, activationConfirmed: false, runId: "run", candidateId: "candidate",
  stage: "shadow_sync", pages: [], reason: "interrupted",
};

describe("confirmed cycle closure", () => {
  it("requires an exact finish receipt", async () => {
    const f = fixture([], [], [ok(receipt("succeeded")), error("offline"), ok({ ok: true })]);
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).resolves.toBeUndefined();
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).rejects.toThrow("offline");
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).rejects.toThrow("not confirmed");
  });

  it("closes the candidate, generation and run through a confirmed receipt", async () => {
    const f = fixture([], [], [ok({
      ok: true, run_id: "run", candidate_id: "candidate", status: "failed", generation_status: "failed",
    })]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: false, run_closure: "failed", activation_status: "not_activated",
    });
    expect(f.rpc).toHaveBeenCalledWith("pe_forpromotional_abort_candidate_v2", {
      p_run_id: "run", p_candidate_id: "candidate",
      p_result: { stage: "shadow_sync", pages: [], candidate_id: "candidate", activation_status: "not_activated" },
      p_error: "interrupted",
    });
    expect(f.from).not.toHaveBeenCalled();
  });

  it("requires reconciliation after a lost closure response", async () => {
    const f = fixture([ok(row("failed"))], [], [new Error("connection lost")]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, run_closure: "unconfirmed", candidate_status: "failed",
    });
  });

  it("preserves an active candidate after a lost activation response", async () => {
    const f = fixture([ok(row("active"))], [], [error("candidate cannot be safely closed")]);
    expect(await closeFailedCycle(f.db, { ...input, stage: "activate" })).toMatchObject({
      requires_reconciliation: true, activation_status: "active", candidate_status: "active",
    });
    expect(f.writes).toHaveLength(0);
  });

  it("does not confirm a closure for another candidate or an incomplete receipt", async () => {
    const f = fixture([ok(row("building"))], [], [ok({
      ok: true, run_id: "run", candidate_id: "other", status: "failed", generation_status: "failed",
    })]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, run_closure: "unconfirmed", candidate_status: "building",
    });
  });

  it("requires reconciliation when both closure and candidate read fail", async () => {
    const f = fixture([new Error("read unavailable")], [], [error("offline")]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, run_closure: "unconfirmed",
    });
    expect(f.writes).toHaveLength(0);
  });

  it("rejects a finish receipt for another run or a thrown transport error", async () => {
    const f = fixture([], [], [ok({ ok: true, run_id: "other", status: "succeeded" }), new Error("timeout")]);
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).rejects.toThrow("not confirmed");
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).rejects.toThrow("timeout");
  });

  it("does not turn a confirmed activation into a failure when finish fails", async () => {
    const f = fixture([], [], [error("finish unavailable")]);
    await expect(finishRun(f.db, "run", "succeeded", {}, null)).rejects.toThrow("finish unavailable");
    expect(await closeFailedCycle(f.db, { ...input, stage: "finish", activationConfirmed: true }))
      .toMatchObject({ requires_reconciliation: true, activation_status: "active", run_closure: "unconfirmed" });
    expect(f.from).not.toHaveBeenCalled();
    expect(f.rpc).toHaveBeenCalledOnce();
  });

  it("does not close an unidentified run or a changed candidate", async () => {
    const f = fixture([ok(row("rolled_back"))], [], []);
    expect(await closeFailedCycle(f.db, { ...input, runId: null })).toMatchObject({ requires_reconciliation: true });
    expect(await failCandidate(f.db, "candidate", "run", "error")).toMatchObject({ status: "changed" });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("does not request reconciliation before a begin attempt", async () => {
    const f = fixture([], [], []);
    expect(await closeFailedCycle(f.db, { ...input, beginAttempted: false }))
      .toMatchObject({ requires_reconciliation: false, run_closure: "not_required" });
    expect(f.from).not.toHaveBeenCalled();
  });
});
