// Test setup only: the table of the statistics module in the local D1 of the workerd tests. In an app the table
// comes from the migration that `npm run db:generate` writes from adapters/schema.ts and `npm run db:migrate:local`
// applies (ADR-016, E26-02). This is that migration's SQL, verbatim: test/compute/python-compute.test.ts runs both
// scripts on a copy of the app with this module's schema and requires the generated migration.sql to equal it.
import type { D1Database } from "@cloudflare/workers-types";

export const STATISTICS_MIGRATION_SQL = `CREATE TABLE \`statistics_summaries\` (
	\`id\` text PRIMARY KEY,
	\`sample_size\` integer NOT NULL,
	\`mean\` real NOT NULL,
	\`min\` real NOT NULL,
	\`max\` real NOT NULL,
	\`stdev\` real NOT NULL,
	\`created_at\` text NOT NULL
);
`;

export async function resetSummariesTable(db: D1Database): Promise<void> {
  await db.batch([db.prepare("DROP TABLE IF EXISTS statistics_summaries"), db.prepare(STATISTICS_MIGRATION_SQL)]);
}
