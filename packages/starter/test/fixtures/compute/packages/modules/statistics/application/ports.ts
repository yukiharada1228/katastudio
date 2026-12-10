// Ports of the statistics module, in domain types only. The composition root binds them to adapters: the
// Inference Port to the HTTP adapter of the optional Python compute service (adapters/compute-http/), the
// repository to Drizzle (D1). In tests both have in-memory or fake implementations.
import type { Result } from "../../../shared/result";
import type { ComputedSummary, Sample, Summary } from "../domain/summary";

/** Why a computation did not give a usable result. No service message, URL or input is carried. */
export type InferenceFailure =
  /** The app runs without the compute service (no or no loopback COMPUTE_URL). */
  | { readonly kind: "not-configured" }
  /** The service did not answer: not started, unreachable, or past the deadline. */
  | { readonly kind: "unavailable"; readonly reason: "unreachable" | "timeout" | "service-error" }
  /** The service refused the sample (validation, a result it cannot represent, too large). */
  | { readonly kind: "rejected"; readonly code: "validation_error" | "computation_error" | "payload_too_large" }
  /** The response is outside the contract (openapi.json): nothing from it may be stored. */
  | { readonly kind: "contract-violation" };

/** The Inference Port: computations the app delegates to the compute service. Never throws for a failure. */
export interface InferencePort {
  summarize(sample: Sample): Promise<Result<ComputedSummary, InferenceFailure>>;
}

/** A stored summary. */
export interface SummaryRecord {
  readonly id: string;
  readonly summary: Summary;
  /** ISO 8601 (UTC) time it was stored. */
  readonly createdAt: string;
}

export interface SummaryRepository {
  /** Stores a new record. Its id is fresh (`StatisticsDeps.newId`). Rejects with PersistenceError only. */
  add(record: SummaryRecord): Promise<void>;
  /** At most `limit` records, newest first (then by id). */
  list(limit: number): Promise<readonly SummaryRecord[]>;
}

export interface StatisticsDeps {
  readonly inference: InferencePort;
  readonly summaries: SummaryRepository;
  readonly newId: () => string;
  readonly now: () => Date;
}
