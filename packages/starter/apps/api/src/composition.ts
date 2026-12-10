// Composition root (ADR-041): the only place that turns bindings into adapters and joins ports to them.
// It injects bindings only; it never runs a query or business logic.
import { drizzle } from "drizzle-orm/d1";
import { MissingD1BindingError } from "../../../packages/platform/db/d1-binding";
import type { Db } from "../../../packages/platform/db/db";
import type { Bindings } from "./bindings";
import type { AppDeps } from "./router";

export interface Platform {
  readonly db: Db;
  readonly now: () => Date;
}

export function createPlatform(env: Bindings): Platform {
  // A missing binding fails here, by name, before any procedure runs (E09-05). The binding itself is only ever
  // passed to drizzle() here (ADR-019 D-2 (a)); packages/platform/db/d1-connection.ts makes the same database.
  if (!env.DB) throw new MissingD1BindingError("DB");
  return { db: drizzle(env.DB), now: () => new Date() };
}

/** Persistence modules receive `platform.db` (test/fixtures/booking); the system module only needs the clock. */
export function compose(env: Bindings, platform: Platform = createPlatform(env)): AppDeps {
  return {
    system: { now: platform.now },
  };
}
