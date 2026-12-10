// The table of the statistics module (read by drizzle-kit through apps/api/src/db-schema.ts in an app).
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** One row per stored summary: the result of the compute service after the contract and domain checks. */
export const statisticsSummaries = sqliteTable("statistics_summaries", {
  id: text("id").primaryKey(),
  sampleSize: integer("sample_size").notNull(),
  mean: real("mean").notNull(),
  min: real("min").notNull(),
  max: real("max").notNull(),
  stdev: real("stdev").notNull(),
  createdAt: text("created_at").notNull(),
});
