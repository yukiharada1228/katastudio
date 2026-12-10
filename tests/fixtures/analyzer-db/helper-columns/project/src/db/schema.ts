import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { receiptColumns, shared, timestamps } from '../platform';

export const orderReceipts = sqliteTable('order_receipts', receiptColumns());

export const orders = sqliteTable('orders', {
  id: text('id').primaryKey(),
  total: integer('total').notNull(),
  ...timestamps(),
  ...shared,
  receiptToken: text('receipt_token').references(() => orderReceipts.token),
});
