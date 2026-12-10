import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bookings } from '../../booking/index.ts';

export const payments = sqliteTable('payments', {
  id: text('id').primaryKey(),
  // Foreign key to the booking module's table, through its public entry.
  bookingId: text('booking_id').notNull().references(() => bookings.id),
  amount: integer('amount').notNull(),
  status: text('status', { enum: ['authorized'] }).notNull(),
});
