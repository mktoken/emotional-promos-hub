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

  it("preserves evidence and closes only after the candidate update is confirmed", async () => {
    const f = fixture([ok(row("building"))], [ok(row("failed"))], [ok(receipt("failed"))]);
    const result = await closeFailedCycle(f.db, input);
    expect(result).toMatchObject({ requires_reconciliation: false, run_closure: "failed" });
    expect(f.writes[0]).toMatchObject({
      values: { status: "failed", validation_report: { evidence: "retained", automatic_cycle_failure: "interrupted" } },
      filters: [["id", "candidate"], ["cycle_run_id", "run"], ["status", "building"]],
    });
    expect(f.rpc).toHaveBeenCalledOnce();
  });

  it("accepts a lost update response only after reading the failed state", async () => {
    const f = fixture([ok(row("certified")), ok(row("failed"))], [error("lost response")], [ok(receipt("failed"))]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({ run_closure: "failed" });
    expect(f.rpc).toHaveBeenCalledOnce();
  });

  it("leaves the run open when a candidate write cannot be confirmed", async () => {
    const f = fixture([ok(row("building")), ok(row("building"))], [error("offline")], []);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, run_closure: "unconfirmed", candidate_status: "building",
    });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("preserves an active candidate after a lost activation response", async () => {
    const f = fixture([ok(row("active"))], [], []);
    expect(await closeFailedCycle(f.db, { ...input, stage: "activate" })).toMatchObject({
      requires_reconciliation: true, activation_status: "active",
    });
    expect(f.writes).toHaveLength(0);
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("preserves activation when an update races with activation and its response is lost", async () => {
    const f = fixture([ok(row("certified")), ok(row("active"))], [new Error("connection lost")], []);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, activation_status: "active", candidate_status: "active",
    });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("does not close when the candidate cannot be read", async () => {
    const f = fixture([new Error("read unavailable")], [], []);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, run_closure: "unconfirmed",
    });
    expect(f.writes).toHaveLength(0);
    expect(f.rpc).not.toHaveBeenCalled();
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

  it("reports a failed finish as unconfirmed and does not retry blindly", async () => {
    const f = fixture([ok(row("building"))], [ok(row("failed"))], [error("timeout")]);
    expect(await closeFailedCycle(f.db, input)).toMatchObject({
      requires_reconciliation: true, activation_status: "not_activated", run_closure: "unconfirmed",
    });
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
