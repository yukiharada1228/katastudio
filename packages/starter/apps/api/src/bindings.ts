// Workers bindings of the generated API. Local only: wrangler.jsonc binds a local D1 database (ADR-050).
import type { D1Database } from "@cloudflare/workers-types";

export interface Bindings {
  readonly DB: D1Database;
}

export interface AppEnv {
  Bindings: Bindings;
}
