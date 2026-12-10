// Domain of the compute fixture: a sample of numbers and the summary computed from it. Pure: no package, no I/O,
// no clock (ADR-041). The summary is computed by the optional Python service; the domain decides whether a
// computed result belongs to the sample before it may be stored.
import type { DomainError, Operation, ValueObject } from "../../../shared/domain-kit";
import { err, ok } from "../../../shared/result";

/** The contract's bound (packages/starter-python SummaryRequest: 1 to 10000 values). */
export const MAX_SAMPLE_SIZE = 10_000;

/** 1 to MAX_SAMPLE_SIZE finite numbers. */
export type Sample = ValueObject<"Sample", readonly number[] & { readonly __brand: "Sample" }>;

/** Descriptive statistics of a sample; `stdev` is the population standard deviation. */
export type Summary = ValueObject<
  "Summary",
  {
    readonly count: number;
    readonly mean: number;
    readonly min: number;
    readonly max: number;
    readonly stdev: number;
  }
>;

export type SummaryError = DomainError<
  "SummaryError",
  | { readonly kind: "invalid-sample"; readonly max: number }
  /** The computed result does not describe the sample it was computed from. */
  | { readonly kind: "inconsistent-summary" }
>;

/** What the compute service returned for a sample. An input shape, not a domain element. */
export interface ComputedSummary {
  readonly count: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
  readonly stdev: number;
}

export const parseSample: Operation<readonly number[], Sample, SummaryError> = (values) => {
  if (values.length < 1 || values.length > MAX_SAMPLE_SIZE || !values.every((v) => Number.isFinite(v))) {
    return err({ kind: "invalid-sample", max: MAX_SAMPLE_SIZE });
  }
  return ok(values as Sample);
};

/**
 * Accepts a computed summary only if it describes the sample: the count is the sample size, min and max are the
 * sample's extremes (exact: the service returns input values), stdev is non-negative and every field is finite.
 * The mean is not compared with min and max: a correctly rounded mean can lie one ulp outside them
 * (the service returns mean 0.10000000000000002 for [0.1, 0.1, 0.1], max 0.1).
 */
export const acceptSummary: Operation<{ readonly sample: Sample; readonly computed: ComputedSummary }, Summary, SummaryError> = ({
  sample,
  computed,
}) => {
  const { count, mean, min, max, stdev } = computed;
  let low = Infinity;
  let high = -Infinity;
  for (const v of sample) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  const finite = [count, mean, min, max, stdev].every((v) => Number.isFinite(v));
  if (!finite || count !== sample.length || min !== low || max !== high || stdev < 0) {
    return err({ kind: "inconsistent-summary" });
  }
  return ok({ count, mean, min, max, stdev });
};
