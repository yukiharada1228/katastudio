import type { SQLiteAsyncDatabase } from 'drizzle-orm/sqlite-core';

/** The Drizzle database the adapters receive. The composition root creates it from the D1 binding. */
export type Db = SQLiteAsyncDatabase<'async', unknown>;
