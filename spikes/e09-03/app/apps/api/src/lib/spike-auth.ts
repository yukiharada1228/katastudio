// NEW (KataStudio, E09-03). Replaces VideoQ `apps/api/src/lib/auth.ts` (core/split, 417 lines), which
// could not be cut out minimally: it imports undetermined (`lib/deployment.ts`) and excluded modules
// (`domain/lms/resource-access`, `lib/mcp-auth`, `@better-auth/oauth-provider`) and its core profile is
// Google social login, which needs the network. This keeps only what the spike measures: Better Auth
// with the Drizzle adapter on D1 (email + password, cookie session), no plugins, telemetry off.
import { betterAuth, type DBAdapterInstance } from "better-auth";
import type { Bindings } from "../types/bindings";

export type AuthPersistence = { adapter: DBAdapterInstance };

export function createAuthWithPersistence(env: Bindings, persistence: AuthPersistence) {
  if (!env.BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is required");
  return betterAuth({
    database: persistence.adapter,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    // Better Auth 1.7 ships @better-auth/telemetry. Keep it off explicitly (ADR-050: no outbound traffic).
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    user: { deleteUser: { enabled: true } },
  });
}
