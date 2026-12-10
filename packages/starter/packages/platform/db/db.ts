import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";

/** A statement of a batch: a Drizzle SQLite builder (drizzle-orm RunnableQuery<unknown, "sqlite">, not exported by an allowed entry). */
type BatchStatement = { readonly _: { readonly dialect: "sqlite"; readonly result: unknown } };

/**
 * The Drizzle database that persistence adapters receive. Only the composition root creates it, with
 * `drizzle(env.DB)` from `drizzle-orm/d1` (ADR-041; ADR-019 D-2 (a)/(e): no other file imports `drizzle-orm/d1`
 * or touches the binding). This is the part of `DrizzleD1Database` that adapters use, declared from
 * `drizzle-orm/sqlite-core`; it has no `$client`. The composition root's `Platform.db: Db` checks that
 * `drizzle(env.DB)` is assignable to it.
 */
export interface Db extends SQLiteAsyncDatabase<"async", unknown> {
  /** One round trip and one implicit transaction on D1 (DrizzleD1Database.batch). */
  batch<T extends readonly [BatchStatement, ...BatchStatement[]]>(
    statements: T,
  ): Promise<{ -readonly [K in keyof T]: T[K]["_"]["result"] }>;
}
