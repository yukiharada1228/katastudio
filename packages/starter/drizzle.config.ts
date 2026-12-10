// drizzle-kit 1.0.0-rc.6 (ADR-016): reads every table of the app from apps/api/src/db-schema.ts and writes
// migrations/<time>_<name>/migration.sql and snapshot.json, which Wrangler applies to the local D1 database
// (wrangler.jsonc migrations_pattern). Only `generate` and `check` run, through scripts/db/ (`npm run db:generate`,
// `npm run db:check`). No credentials and no database URL: drizzle-kit never connects to a database here.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./apps/api/src/db-schema.ts",
  out: "./migrations",
});
