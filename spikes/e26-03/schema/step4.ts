// step4: make users.display_name NOT NULL with a default. SQLite cannot do this in place,
// so Drizzle Kit generates a rebuild of `users`, the parent of posts (ON DELETE CASCADE).
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull().default(''),
  createdAt: integer('created_at'),
});

export const posts = sqliteTable('posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
});
