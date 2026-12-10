// Composition root of the compute fixture app: the D1 binding → Drizzle → summary repository, and COMPUTE_URL →
// the HTTP adapter of the Inference Port. It only constructs: no query, no request to the compute service. A
// missing or non-loopback COMPUTE_URL is not an error here, so the rest of the app starts without Python; the
// adapter answers `not-configured` when a computation is asked for.
import { drizzle } from "drizzle-orm/d1";
import { createDrizzleSummaryRepository, createHttpInference } from "../../../packages/modules/statistics";
import { MissingD1BindingError } from "../../../packages/platform/db/d1-binding";
import type { Db } from "../../../packages/platform/db/db";
import type { Bindings } from "./bindings";
import type { AppDeps } from "./router";

export interface Platform {
  readonly db: Db;
  readonly fetch: typeof fetch;
  readonly newId: () => string;
  readonly now: () => Date;
}

export function createPlatform(env: Bindings): Platform {
  if (!env.DB) throw new MissingD1BindingError("DB");
  return { db: drizzle(env.DB), fetch: (input, init) => fetch(input, init), newId: () => crypto.randomUUID(), now: () => new Date() };
}

export function compose(env: Bindings, platform: Platform = createPlatform(env)): AppDeps {
  return {
    statistics: {
      inference: createHttpInference({ baseUrl: env.COMPUTE_URL, fetch: platform.fetch }),
      summaries: createDrizzleSummaryRepository(platform.db),
      newId: platform.newId,
      now: platform.now,
    },
  };
}
