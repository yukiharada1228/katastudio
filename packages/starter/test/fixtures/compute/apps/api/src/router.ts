// Router of the compute fixture app (the shape of apps/api/src/router.ts with the statistics module).
import { statisticsRouter, type StatisticsDeps } from "../../../packages/modules/statistics";
import { t } from "../../../packages/platform/trpc/init";

export interface AppDeps {
  readonly statistics: StatisticsDeps;
}

export function createAppRouter(deps: AppDeps) {
  return t.router({
    statistics: statisticsRouter(deps.statistics),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
