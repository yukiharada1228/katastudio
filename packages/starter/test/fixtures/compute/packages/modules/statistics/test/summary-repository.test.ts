// The summary repository on the local D1 (workerd) and in memory: same contract, and the migration SQL matches the
// Drizzle schema column by column.
import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { beforeEach, describe, expect, it } from "vitest";
import { createDrizzleSummaryRepository } from "../adapters/drizzle-summary-repository";
import { createInMemorySummaryRepository } from "../adapters/in-memory-summary-repository";
import { statisticsSummaries } from "../adapters/schema";
import type { SummaryRecord, SummaryRepository } from "../application/ports";
import { PersistenceError } from "../../../shared/persistence-error";
import { resetSummariesTable } from "./d1-table";

const adapters: [string, () => SummaryRepository][] = [
  ["in-memory", () => createInMemorySummaryRepository()],
  ["drizzle (local D1)", () => createDrizzleSummaryRepository(drizzle(env.DB))],
];
const record = (id: string, createdAt: string, mean = 1.5): SummaryRecord => ({
  id,
  summary: { count: 2, mean, min: 1, max: 2, stdev: 0.5 },
  createdAt,
});

beforeEach(async () => {
  await resetSummariesTable(env.DB);
});

describe("summary repository contract", () => {
  it.each(adapters)("%s: stores records and lists them newest first, then by id, up to the limit", async (_name, make) => {
    const repo = make();
    expect(await repo.list(10)).toEqual([]);
    await repo.add(record("b", "2026-12-10T10:00:00.000Z"));
    await repo.add(record("a", "2026-12-10T10:00:00.000Z", 0.10000000000000002));
    await repo.add(record("c", "2026-12-10T11:00:00.000Z"));
    expect((await repo.list(10)).map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect((await repo.list(2)).map((r) => r.id)).toEqual(["c", "a"]);
    // Doubles round-trip exactly through REAL columns.
    expect((await repo.list(10)).find((r) => r.id === "a")?.summary.mean).toBe(0.10000000000000002);
  });

  it.each(adapters)("%s: a duplicate id rejects with PersistenceError(unique-violation)", async (_name, make) => {
    const repo = make();
    await repo.add(record("a", "2026-12-10T10:00:00.000Z"));
    const error: unknown = await repo.add(record("a", "2026-12-10T10:00:00.000Z")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PersistenceError);
    expect((error as PersistenceError).kind).toBe("unique-violation");
  });

  it("the Drizzle adapter writes the columns of the table", async () => {
    await createDrizzleSummaryRepository(drizzle(env.DB)).add(record("a", "2026-12-10T10:00:00.000Z"));
    const { results } = await env.DB.prepare("SELECT * FROM statistics_summaries").all();
    expect(results).toEqual([{ id: "a", sample_size: 2, mean: 1.5, min: 1, max: 2, stdev: 0.5, created_at: "2026-12-10T10:00:00.000Z" }]);
  });
});

describe("the migration SQL matches the Drizzle schema", () => {
  it("statistics_summaries", async () => {
    const config = getTableConfig(statisticsSummaries);
    const info = (await env.DB.prepare(`PRAGMA table_info(${config.name})`).all<{ name: string; notnull: number; pk: number }>()).results;
    expect(info.map((c) => c.name).sort()).toEqual(config.columns.map((c) => c.name).sort());
    for (const column of config.columns) {
      const row = info.find((c) => c.name === column.name);
      expect(row?.pk === 1, `${column.name} pk`).toBe(column.primary);
      // SQLite reports a PRIMARY KEY text column as nullable; Drizzle marks it not null.
      if (!column.primary) expect(row?.notnull === 1, `${column.name} not null`).toBe(column.notNull);
    }
  });
});
