import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';

export const broken = sqliteTable('broken', {
  id: integer('id').primaryKey(
});
