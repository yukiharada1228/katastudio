import { foreignKey, integer, sqliteTable, text, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey(),
  parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
});

export const folders = sqliteTable(
  'folders',
  {
    id: integer('id').primaryKey(),
    parentId: integer('parent_id'),
    missingRef: integer('missing_ref').references(() => categories.doesNotExist),
  },
  (t) => [foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: 'folders_parent_fk' })],
);
