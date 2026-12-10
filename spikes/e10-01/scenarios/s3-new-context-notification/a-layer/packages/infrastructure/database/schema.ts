import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const bookings = sqliteTable('bookings', {
  id: text('id').primaryKey(),
  slot: text('slot').notNull(),
  customer: text('customer').notNull(),
  amount: integer('amount').notNull(),
  status: text('status', { enum: ['pending', 'confirmed'] }).notNull(),
});

export const notices = sqliteTable('notices', {
  id: text('id').primaryKey(),
  bookingId: text('booking_id').notNull(),
  message: text('message').notNull(),
});

export const payments = sqliteTable('payments', {
  id: text('id').primaryKey(),
  bookingId: text('booking_id').notNull().references(() => bookings.id),
  amount: integer('amount').notNull(),
  status: text('status', { enum: ['authorized'] }).notNull(),
});
