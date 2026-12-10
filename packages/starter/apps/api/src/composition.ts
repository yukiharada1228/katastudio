// Composition root (ADR-041): the only place that turns bindings into adapters and joins ports to them.
// It injects bindings only; it never runs a query or business logic.
import { createD1Connection } from "../../../packages/platform/db/d1-connection";
import type { Db } from "../../../packages/platform/db/db";
import type { Bindings } from "./bindings";
import type { AppDeps } from "./router";

export interface Platform {
  readonly db: Db;
  readonly now: () => Date;
}

export function createPlatform(env: Bindings): Platform {
  return { db: createD1Connection(env.DB), now: () => new Date() };
}

/** Persistence modules (E09-05) receive `platform.db`; the system module only needs the clock. */
export function compose(env: Bindings, platform: Platform = createPlatform(env)): AppDeps {
  return {
    system: { now: platform.now },
  };
}
