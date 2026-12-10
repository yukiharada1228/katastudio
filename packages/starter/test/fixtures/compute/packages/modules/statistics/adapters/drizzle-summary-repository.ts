// SummaryRepository on Drizzle (D1): the standard repository of E29-01 (starter README "Persistence"). Builders
// only, rows mapped to domain values here, and every method rejects with PersistenceError only.
import { asc, desc } from "drizzle-orm";
import type { Db } from "../../../platform/db/db";
import { withPersistenceErrors } from "../../../platform/db/persistence-errors";
import type { SummaryRecord, SummaryRepository } from "../application/ports";
import type { Summary } from "../domain/summary";
import { statisticsSummaries } from "./schema";

type SummaryRow = typeof statisticsSummaries.$inferSelect;

function toRecord(row: SummaryRow): SummaryRecord {
  // Rows were written from checked domain values by this adapter, so they are not parsed again.
  const summary: Summary = { count: row.sampleSize, mean: row.mean, min: row.min, max: row.max, stdev: row.stdev };
  return { id: row.id, summary, createdAt: row.createdAt };
}

export function createDrizzleSummaryRepository(db: Db): SummaryRepository {
  return withPersistenceErrors<SummaryRepository>({
    async add({ id, summary, createdAt }) {
      await db.insert(statisticsSummaries).values({
        id,
        sampleSize: summary.count,
        mean: summary.mean,
        min: summary.min,
        max: summary.max,
        stdev: summary.stdev,
        createdAt,
      });
    },
    async list(limit) {
      const rows = await db
        .select()
        .from(statisticsSummaries)
        .orderBy(desc(statisticsSummaries.createdAt), asc(statisticsSummaries.id))
        .limit(limit);
      return rows.map(toRecord);
    },
  });
}
