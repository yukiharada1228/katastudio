// drizzle-kit configuration of the Studio management DB (ADR-016: drizzle-kit 1.0.0-rc.6, folder format
// migrations/<timestamp>_<name>/migration.sql + snapshot.json). Only `drizzle-kit generate` and `check` are used;
// `drizzle-kit push` and `drizzle-kit migrate` are not (the migrator is src/db/migrator.ts). After generating,
// run `npm run db:manifest` and review the SQL and the manifest together.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
});
