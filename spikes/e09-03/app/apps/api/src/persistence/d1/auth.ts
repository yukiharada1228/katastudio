import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createD1Connection } from "../../db/d1/connection";
import * as schema from "../../db/schema/sqlite";
import { createAuthWithPersistence } from "../../lib/spike-auth";
import type { Bindings } from "../../types/bindings";

export function createD1Auth(env: Bindings, database: D1Database) {
  const db = createD1Connection(database);
  return createAuthWithPersistence(env, {
    // D1 does not support interactive SQL transactions. Its batch mechanism is
    // used by business repositories; Better Auth must not issue BEGIN here.
    adapter: drizzleAdapter(db, {
      provider: "sqlite", transaction: false,
      schema: {
        user: schema.users, session: schema.session, account: schema.account,
        verification: schema.verification,
      },
    }),
  });
}
