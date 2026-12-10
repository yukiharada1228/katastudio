// The database type persistence adapters receive (platform may use drizzle-orm, architecture/rules.json).
import type { SQLiteAsyncDatabase } from 'drizzle-orm/sqlite-core';

export type Db = SQLiteAsyncDatabase<'async', unknown>;
