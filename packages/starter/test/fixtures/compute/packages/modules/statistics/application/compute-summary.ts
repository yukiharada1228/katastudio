// Use-case: compute a summary with the compute service, check it, store it (E11-02). Only a result that passed
// the contract (Zod, in the adapter) and the domain check is stored; any failure stores nothing.
import { err, ok, type Result } from "../../../shared/result";
import { acceptSummary, parseSample, type ComputedSummary, type SummaryError } from "../domain/summary";
import type { InferenceFailure, StatisticsDeps, SummaryRecord } from "./ports";

export const MAX_LIST_LIMIT = 100;

export type StatisticsFailure =
  | SummaryError
  | { readonly kind: "inference"; readonly failure: InferenceFailure }
  | { readonly kind: "invalid-limit"; readonly max: number }
  /** A port threw. The cause stays out of the value: it can carry SQL, parameters or other server data. */
  | { readonly kind: "storage-unavailable" };

export async function computeSummary(deps: StatisticsDeps, values: readonly number[]): Promise<Result<SummaryRecord, StatisticsFailure>> {
  const sample = parseSample(values);
  if (!sample.ok) return sample;
  let computed: Result<ComputedSummary, InferenceFailure>;
  try {
    computed = await deps.inference.summarize(sample.value);
  } catch {
    // The port does not throw by contract; an adapter bug must not become a stored result either.
    return err({ kind: "inference", failure: { kind: "unavailable", reason: "service-error" } });
  }
  if (!computed.ok) return err({ kind: "inference", failure: computed.error });
  const summary = acceptSummary({ sample: sample.value, computed: computed.value });
  if (!summary.ok) return summary;
  const record: SummaryRecord = { id: deps.newId(), summary: summary.value, createdAt: deps.now().toISOString() };
  try {
    await deps.summaries.add(record);
  } catch {
    return err({ kind: "storage-unavailable" });
  }
  return ok(record);
}

export async function listSummaries(deps: StatisticsDeps, limit = MAX_LIST_LIMIT): Promise<Result<readonly SummaryRecord[], StatisticsFailure>> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) return err({ kind: "invalid-limit", max: MAX_LIST_LIMIT });
  try {
    return ok(await deps.summaries.list(limit));
  } catch {
    return err({ kind: "storage-unavailable" });
  }
}
