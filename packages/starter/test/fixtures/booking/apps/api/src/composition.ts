// Composition root of the booking fixture app: what apps/api/src/composition.ts becomes once a module with a
// port is added. It turns the D1 binding into the Drizzle database and binds each port to its adapter. It only
// constructs: it runs no query and no business rule (test/booking/composition.test.ts records every D1 call).
import { createDrizzleBookingRepository } from "../../../packages/modules/booking";
import { drizzle } from "drizzle-orm/d1";
import { MissingD1BindingError } from "../../../packages/platform/db/d1-binding";
import type { Db } from "../../../packages/platform/db/db";
import type { Bindings } from "./bindings";
import type { AppDeps } from "./router";

export interface Platform {
  readonly db: Db;
  readonly newId: () => string;
}

export function createPlatform(env: Bindings): Platform {
  if (!env.DB) throw new MissingD1BindingError("DB");
  return { db: drizzle(env.DB), newId: () => crypto.randomUUID() };
}

export function compose(env: Bindings, platform: Platform = createPlatform(env)): AppDeps {
  return {
    booking: { bookings: createDrizzleBookingRepository(platform.db), newId: platform.newId },
  };
}
