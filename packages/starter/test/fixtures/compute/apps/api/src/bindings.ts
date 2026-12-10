// Workers bindings of the compute fixture app: the starter's (DB: local D1) plus the optional compute service URL.
// COMPUTE_URL is a plain variable (wrangler.jsonc `vars` or .dev.vars), e.g. "http://127.0.0.1:8001"; it is not a
// secret. Without it the app runs and the statistics procedures answer COMPUTE_NOT_CONFIGURED.
// The Python service gets none of these: it receives only the request body (DB-12).
import type { Bindings as StarterBindings } from "../../../../../../apps/api/src/bindings";

export interface Bindings extends StarterBindings {
  readonly COMPUTE_URL?: string;
}

export interface AppEnv {
  Bindings: Bindings;
}
