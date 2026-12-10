// Negative fixture: sql fragments and drivers outside the persistence boundary.
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1'; // expect: db-policy/driver-import
import Database from 'better-sqlite3'; // expect: db-policy/driver-import

export const rule = sql`coalesce(${1}, 0)`; // expect: db-policy/sql-layer
export const unused = [drizzle, Database];
