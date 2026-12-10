// tRPC router of the statistics module. Procedures call the use-cases directly (C2) and turn a returned failure
// into the shared application error. A computation that cannot be done (no service, timeout, a response outside
// the contract) is `unavailable` and stores nothing; the service's own messages never reach the client.
import {
  unavailable,
  validationFailure,
  type ApplicationError,
} from "../../../shared/application-errors";
import type { Result } from "../../../shared/result";
import { publicProcedure, t } from "../../../platform/trpc/init";
import { computeSummary, listSummaries, type StatisticsFailure } from "../application/compute-summary";
import type { StatisticsDeps, SummaryRecord } from "../application/ports";
import { computeSummaryInput, listSummariesInput, summaryListOutput, summaryRecordOutput } from "../contracts";

interface SummaryView {
  readonly id: string;
  readonly count: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
  readonly stdev: number;
  readonly createdAt: string;
}

function toApplicationError(failure: StatisticsFailure): ApplicationError {
  switch (failure.kind) {
    case "invalid-sample":
      return validationFailure(`Values must be 1 to ${failure.max} finite numbers.`, "INVALID_SAMPLE");
    case "invalid-limit":
      return validationFailure(`Limit must be between 1 and ${failure.max}.`, "INVALID_LIMIT");
    case "inconsistent-summary":
      return unavailable("The computation returned an inconsistent result.", "COMPUTE_CONTRACT_VIOLATION");
    case "storage-unavailable":
      return unavailable("Summaries are unavailable.");
    case "inference":
      switch (failure.failure.kind) {
        case "not-configured":
          return unavailable("The compute service is not configured.", "COMPUTE_NOT_CONFIGURED");
        case "unavailable":
          return unavailable("The compute service is unavailable.", "COMPUTE_UNAVAILABLE");
        case "rejected":
          return validationFailure("The values cannot be summarized.", "COMPUTE_REJECTED");
        case "contract-violation":
          return unavailable("The computation returned an invalid result.", "COMPUTE_CONTRACT_VIOLATION");
      }
  }
}

function unwrap<T>(result: Result<T, StatisticsFailure>): T {
  if (!result.ok) throw toApplicationError(result.error);
  return result.value;
}

function toView({ id, summary, createdAt }: SummaryRecord): SummaryView {
  return { id, ...summary, createdAt };
}

export function statisticsRouter(deps: StatisticsDeps) {
  return t.router({
    summarize: publicProcedure
      .input(computeSummaryInput)
      .output(summaryRecordOutput)
      .mutation(async ({ input }): Promise<SummaryView> => toView(unwrap(await computeSummary(deps, input.values)))),
    list: publicProcedure
      .input(listSummariesInput)
      .output(summaryListOutput)
      .query(async ({ input }): Promise<SummaryView[]> => unwrap(await listSummaries(deps, input?.limit)).map(toView)),
  });
}
