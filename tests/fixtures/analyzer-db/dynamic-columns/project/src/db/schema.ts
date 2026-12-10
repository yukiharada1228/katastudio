import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Columns built by functions with parameters and by expressions: the analyzer reports them as unsupported and
// does not guess their names (ADR-008).
function auditColumns(prefix: string) {
  return { [`${prefix}At`]: integer(`${prefix}_at`) };
}

const names = ['a', 'b'];

export const events = sqliteTable('events', {
  id: integer('id').primaryKey(),
  ...auditColumns('created'),
});

export const generated = sqliteTable('generated', Object.fromEntries(names.map((n) => [n, text(n)])));

const columnName = 'label';
export const labels = sqliteTable('labels', {
  id: integer('id').primaryKey(),
  label: text(columnName).notNull(),
  [names[0] ?? 'x']: text('computed'),
});

const tableName = 'dynamic_name';
export const dynamicName = sqliteTable(tableName, { id: integer('id') });
