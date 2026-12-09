import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

// object form
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
});

// callback form + extra config callback
export const todos = sqliteTable(
  'todos',
  (t) => ({
    id: t.integer().primaryKey({ autoIncrement: true }),
    title: t.text().notNull(),
    status: t.text({ enum: ['open', 'done', 'archived'] }).notNull().default('open'),
    ownerId: t.integer('owner_id').references(() => users.id),
  }),
  (table) => [index('todos_title_idx').on(table.title)],
);
