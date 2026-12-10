import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  banned: integer('banned'),
  banExpires: text('ban_expires'),
  revision: integer('revision').notNull().default(0),
  payload: text('payload'),
  // a DB-clock default is allowed in schema files only
  createdAt: text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
});

export const receipts = sqliteTable('mutation_receipts', {
  id: text('id').primaryKey(),
  resourceId: text('resource_id').notNull(),
});
