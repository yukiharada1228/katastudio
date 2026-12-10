import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const bookings = sqliteTable('bookings', {
  id: text('id').primaryKey(),
  slot: text('slot').notNull(),
  customer: text('customer').notNull(),
  amount: integer('amount').notNull(),
  partySize: integer('party_size').notNull(),
  status: text('status', { enum: ['pending', 'confirmed'] }).notNull(),
});
