// SummaryRepository in memory, for use-case tests. Same contract as the Drizzle adapter.
import { PersistenceError } from "../../../shared/persistence-error";
import type { SummaryRecord, SummaryRepository } from "../application/ports";

export function createInMemorySummaryRepository(): SummaryRepository & { readonly records: readonly SummaryRecord[] } {
  const records: SummaryRecord[] = [];
  return {
    records,
    add(record) {
      if (records.some((r) => r.id === record.id)) {
        return Promise.reject(new PersistenceError("unique-violation", "statistics_summaries.id"));
      }
      records.push(record);
      return Promise.resolve();
    },
    list(limit) {
      const sorted = [...records].sort((a, b) =>
        a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      return Promise.resolve(sorted.slice(0, limit));
    },
  };
}
