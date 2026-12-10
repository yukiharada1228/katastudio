// tRPC router of the system module. Procedures call the use-case directly (no string-keyed bus; ADR-041).
import { publicProcedure, t } from "../../../platform/trpc/init";
import { echo, type EchoDeps } from "../application/echo";
import { echoInput, echoOutput } from "../contracts";

export function systemRouter(deps: EchoDeps) {
  return t.router({
    echo: publicProcedure.input(echoInput).output(echoOutput).query(({ input }) => echo(deps, input)),
  });
}
