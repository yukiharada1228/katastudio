// Domain and use-case of the statistics fixture (Node, no I/O): the sample bounds, the check of a computed result
// against its sample, and that only a checked result is stored (E11-02 AT02 at the use-case level).
import { describe, expect, it } from "vitest";
import { err, ok, type Result } from "../../../shared/result";
import { createInMemorySummaryRepository } from "../adapters/in-memory-summary-repository";
import { computeSummary, listSummaries } from "../application/compute-summary";
import type { InferenceFailure, InferencePort, StatisticsDeps, SummaryRepository } from "../application/ports";
import { acceptSummary, MAX_SAMPLE_SIZE, parseSample, type ComputedSummary, type Sample } from "../domain/summary";

const NOW = new Date("2026-12-10T12:00:00.000Z");

function fakeInference(answer: (sample: Sample) => Result<ComputedSummary, InferenceFailure>): InferencePort & { calls: number } {
  const port = {
    calls: 0,
    summarize(sample: Sample) {
      port.calls++;
      return Promise.resolve(answer(sample));
    },
  };
  return port;
}

const correct = (sample: Sample): Result<ComputedSummary, InferenceFailure> => {
  const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
  const stdev = Math.sqrt(sample.reduce((a, b) => a + (b - mean) ** 2, 0) / sample.length);
  return ok({ count: sample.length, mean, min: Math.min(...sample), max: Math.max(...sample), stdev });
};

function deps(inference: InferencePort, summaries: SummaryRepository = createInMemorySummaryRepository()): StatisticsDeps {
  let n = 0;
  return { inference, summaries, newId: () => `s-${++n}`, now: () => NOW };
}

describe("domain", () => {
  it("a sample has 1 to MAX_SAMPLE_SIZE finite numbers", () => {
    expect(parseSample([1]).ok).toBe(true);
    expect(parseSample(Array.from({ length: MAX_SAMPLE_SIZE }, (_, i) => i)).ok).toBe(true);
    for (const bad of [[], Array.from({ length: MAX_SAMPLE_SIZE + 1 }, () => 1), [1, Number.NaN], [Infinity], [-Infinity, 1]]) {
      expect(parseSample(bad)).toEqual(err({ kind: "invalid-sample", max: MAX_SAMPLE_SIZE }));
    }
  });

  it("accepts a summary that describes the sample, including a mean one ulp above max (service output for [0.1, 0.1, 0.1])", () => {
    const sample = [0.1, 0.1, 0.1] as unknown as Sample;
    const computed = { count: 3, mean: 0.10000000000000002, min: 0.1, max: 0.1, stdev: 1.3877787807814457e-17 };
    expect(acceptSummary({ sample, computed })).toEqual(ok(computed));
  });

  it.each([
    ["count", { count: 2 }],
    ["min", { min: 0 }],
    ["max", { max: 4 }],
    ["negative stdev", { stdev: -1 }],
    ["non-finite mean", { mean: Number.NaN }],
  ])("rejects a summary with a wrong %s", (_name, change) => {
    const sample = [1, 2, 3] as unknown as Sample;
    const computed = { count: 3, mean: 2, min: 1, max: 3, stdev: 0.816496580927726, ...change };
    expect(acceptSummary({ sample, computed })).toEqual(err({ kind: "inconsistent-summary" }));
  });
});

describe("computeSummary", () => {
  it("normal: computes, checks and stores the result", async () => {
    const repo = createInMemorySummaryRepository();
    const result = await computeSummary(deps(fakeInference(correct), repo), [1, 2, 3, 4]);
    expect(result).toEqual(ok({ id: "s-1", summary: { count: 4, mean: 2.5, min: 1, max: 4, stdev: Math.sqrt(1.25) }, createdAt: NOW.toISOString() }));
    expect(repo.records).toHaveLength(1);
  });

  it("edge: an empty sample is refused before the service is called", async () => {
    const inference = fakeInference(correct);
    const repo = createInMemorySummaryRepository();
    expect(await computeSummary(deps(inference, repo), [])).toEqual(err({ kind: "invalid-sample", max: MAX_SAMPLE_SIZE }));
    expect(inference.calls).toBe(0);
    expect(repo.records).toEqual([]);
  });

  it("edge: the largest sample of the contract is computed and stored", async () => {
    const repo = createInMemorySummaryRepository();
    const values = Array.from({ length: MAX_SAMPLE_SIZE }, (_, i) => i - 5000);
    const result = await computeSummary(deps(fakeInference(correct), repo), values);
    expect(result.ok && result.value.summary).toMatchObject({ count: MAX_SAMPLE_SIZE, min: -5000, max: 4999 });
    expect(repo.records).toHaveLength(1);
  });

  it("AT02: a result that does not describe the sample is refused and nothing is stored", async () => {
    const repo = createInMemorySummaryRepository();
    const lying = fakeInference(() => ok({ count: 99, mean: 0, min: 0, max: 0, stdev: 0 }));
    expect(await computeSummary(deps(lying, repo), [1, 2])).toEqual(err({ kind: "inconsistent-summary" }));
    expect(repo.records).toEqual([]);
  });

  it.each<InferenceFailure>([
    { kind: "not-configured" },
    { kind: "unavailable", reason: "unreachable" },
    { kind: "unavailable", reason: "timeout" },
    { kind: "unavailable", reason: "service-error" },
    { kind: "rejected", code: "computation_error" },
    { kind: "contract-violation" },
  ])("failure: %o is returned and nothing is stored", async (failure) => {
    const repo = createInMemorySummaryRepository();
    expect(await computeSummary(deps(fakeInference(() => err(failure)), repo), [1])).toEqual(err({ kind: "inference", failure }));
    expect(repo.records).toEqual([]);
  });

  it("failure: an adapter that throws becomes unavailable, nothing stored", async () => {
    const repo = createInMemorySummaryRepository();
    const throwing: InferencePort = { summarize: () => Promise.reject(new Error("bug")) };
    expect(await computeSummary(deps(throwing, repo), [1])).toEqual(err({ kind: "inference", failure: { kind: "unavailable", reason: "service-error" } }));
    expect(repo.records).toEqual([]);
  });

  it("failure: a repository that throws becomes storage-unavailable", async () => {
    const broken: SummaryRepository = { add: () => Promise.reject(new Error("db")), list: () => Promise.reject(new Error("db")) };
    expect(await computeSummary(deps(fakeInference(correct), broken), [1])).toEqual(err({ kind: "storage-unavailable" }));
    expect(await listSummaries(deps(fakeInference(correct), broken))).toEqual(err({ kind: "storage-unavailable" }));
  });

  it("listSummaries bounds the limit", async () => {
    const d = deps(fakeInference(correct));
    expect(await listSummaries(d, 0)).toEqual(err({ kind: "invalid-limit", max: 100 }));
    expect(await listSummaries(d, 101)).toEqual(err({ kind: "invalid-limit", max: 100 }));
    expect(await listSummaries(d, 1)).toEqual(ok([]));
  });
});
