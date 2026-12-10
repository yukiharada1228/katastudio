// Same settings as VideoQ `apps/api/drizzle.d1.config.ts` (core/whole), with the schema path and
// output folder of this spike. drizzle-kit 1.0.0-rc.6 writes `migrations/<timestamp>_<name>/migration.sql`
// (ADR-016), applied with `wrangler d1 migrations apply --local`.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./app/apps/api/src/db/schema/sqlite/index.ts",
  out: "./migrations",
  dialect: "sqlite",
  verbose: true,
});
