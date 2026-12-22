import type { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export type CycleDb = ReturnType<typeof createClient>;

type CandidateDisposition = {
  status: "failed" | "active" | "changed" | "unconfirmed";
  observed_status?: string;
  error?: string;
};

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? value as Record<string, unknown> : {};

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(object(error).message ?? error ?? "unknown error");

async function readCandidate(db: CycleDb, candidateId: string, runId: string) {
  const { data, error } = await db.from("forpromotional_atomic_candidates")
    .select("id,status,cycle_run_id,validation_report")
    .eq("id", candidateId).eq("cycle_run_id", runId).maybeSingle();
  if (error) throw new Error("candidate read: " + error.message);
  if (!data || data.id !== candidateId || data.cycle_run_id !== runId) {
    throw new Error("candidate not found for run");
  }
  return data as Record<string, unknown>;
}

function disposition(status: unknown): CandidateDisposition {
  if (status === "failed" || status === "active") return { status, observed_status: status };
  if (status === "superseded" || status === "rolled_back") {
    return { status: "changed", observed_status: status };
  }
  return { status: "unconfirmed", observed_status: String(status ?? "unknown") };
}

// A conditional update cannot change an activated candidate. A lost response is
// resolved by reading the candidate again, and an unconfirmed write stays open.
export async function failCandidate(
  db: CycleDb, candidateId: string, runId: string, reason: string,
): Promise<CandidateDisposition> {
  let current: Record<string, unknown>;
  try {
    current = await readCandidate(db, candidateId, runId);
  } catch (error) {
    return { status: "unconfirmed", error: message(error) };
  }
  if (current.status !== "building" && current.status !== "certified") {
    return disposition(current.status);
  }

  let updateError: string | undefined;
  try {
    const { data, error } = await db.from("forpromotional_atomic_candidates")
      .update({
        status: "failed",
        validation_report: {
          ...object(current.validation_report),
          automatic_cycle_failure: reason.slice(0, 2000),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", candidateId).eq("cycle_run_id", runId).eq("status", String(current.status))
      .select("id,status,cycle_run_id").maybeSingle();
    if (!error && data?.id === candidateId && data?.cycle_run_id === runId && data?.status === "failed") {
      return { status: "failed", observed_status: "failed" };
    }
    updateError = error ? error.message : "candidate update was not confirmed";
  } catch (error) {
    updateError = message(error);
  }

  try {
    const observed = await readCandidate(db, candidateId, runId);
    const result = disposition(observed.status);
    return result.status === "unconfirmed" ? { ...result, error: updateError } : result;
  } catch (error) {
    return { status: "unconfirmed", error: updateError + "; " + message(error) };
  }
}

export async function finishRun(
  db: CycleDb, runId: string, status: "succeeded" | "failed" | "skipped",
  result: Record<string, unknown>, failure: string | null,
): Promise<void> {
  const { data, error } = await db.rpc("pe_forpromotional_cycle_finish_v1", {
    p_run_id: runId, p_status: status, p_result: result, p_error: failure,
  });
  if (error) throw new Error("cycle finish: " + error.message);
  const receipt = object(data);
  if (receipt.ok !== true || receipt.run_id !== runId || receipt.status !== status) {
    throw new Error("cycle finish was not confirmed");
  }
}

export async function closeFailedCycle(db: CycleDb | null, input: {
  beginAttempted: boolean;
  activationConfirmed: boolean;
  runId: string | null;
  candidateId: string | null;
  stage: string;
  pages: Array<Record<string, unknown>>;
  reason: string;
}): Promise<Record<string, unknown>> {
  const base = { requires_reconciliation: true, run_closure: "unconfirmed" };
  if (input.activationConfirmed) return { ...base, activation_status: "active" };
  if (!input.beginAttempted) {
    return {
      requires_reconciliation: false, run_closure: "not_required",
      activation_status: "not_attempted",
    };
  }
  if (!db || !input.runId || !input.candidateId) {
    return { ...base, activation_status: "unconfirmed", closure_error: "cycle identity not confirmed" };
  }

  try {
    const { data, error } = await db.rpc("pe_forpromotional_abort_candidate_v2", {
      p_run_id: input.runId, p_candidate_id: input.candidateId,
      p_result: { stage: input.stage, pages: input.pages, candidate_id: input.candidateId,
        activation_status: "not_activated" },
      p_error: input.reason.slice(0, 2000),
    });
    if (error) throw new Error(error.message);
    const receipt = object(data);
    if (receipt.ok !== true || receipt.run_id !== input.runId || receipt.candidate_id !== input.candidateId
        || receipt.status !== "failed" || receipt.generation_status !== "failed") {
      throw new Error("failed cycle closure was not confirmed");
    }
    return { requires_reconciliation: false, run_closure: "failed", activation_status: "not_activated" };
  } catch (error) {
    // A lost response may hide a committed activation or closure. Read the
    // candidate and leave the run for reconciliation unless closure was confirmed.
    try {
      const candidate = await readCandidate(db, input.candidateId, input.runId);
      const observed = disposition(candidate.status);
      return {
        ...base, activation_status: observed.status === "active" ? "active"
          : observed.status === "changed" ? "changed" : "unconfirmed",
        candidate_status: observed.observed_status ?? "unconfirmed", closure_error: message(error),
      };
    } catch (readError) {
      return { ...base, activation_status: "unconfirmed",
        closure_error: message(error) + "; " + message(readError) };
    }
  }
}
