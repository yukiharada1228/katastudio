import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';

export const fine = sqliteTable('fine', { id: integer('id').primaryKey() });
