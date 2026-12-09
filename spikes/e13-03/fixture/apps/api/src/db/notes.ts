import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';

// Columns shared through a spread helper: the column list is not visible syntactically in the table call.
const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }),
};

export const notes = sqliteTable('notes', {
  id: integer('id').primaryKey(),
  body: text('body').notNull(),
  ...timestamps,
});
