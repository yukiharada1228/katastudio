// The application router: every module's router under its module name, and the AppRouter type for the web client.
import { systemRouter, type EchoDeps } from "../../../packages/modules/system";
import { t } from "../../../packages/platform/trpc/init";

export interface AppDeps {
  readonly system: EchoDeps;
}

export function createAppRouter(deps: AppDeps) {
  return t.router({
    system: systemRouter(deps.system),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
