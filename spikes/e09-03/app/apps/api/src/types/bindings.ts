// NEW (KataStudio, E09-03). VideoQ `apps/api/src/types/bindings.ts` has lines from a non-author
// account (E09-01 §8.2), so it is not copied. Only the bindings this spike uses.
import type { D1Database } from "@cloudflare/workers-types";

export type Bindings = {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  /** Hex-encoded 32-byte AES-GCM key for user secrets (test value only). */
  USER_SECRET_KEY: string;
};

export type AppEnv = { Bindings: Bindings };
