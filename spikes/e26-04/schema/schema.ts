// E26-04 fixture schema. STEP=1 is the initial state; STEP=2 makes one column NOT NULL DEFAULT in every parent table,
// which SQLite cannot do with ALTER TABLE, so drizzle-kit generates a table rebuild (__new_X, copy, DROP, RENAME).
// Parents and the reference action of their children:
//   users_c <- posts_c (CASCADE) <- comments_c (CASCADE, grandchild)
//   users_n <- posts_n (SET NULL)
//   users_r <- posts_r (RESTRICT)
//   users_a <- posts_a (NO ACTION, the SQLite default)
//   nodes   <- nodes   (self reference, CASCADE)
//   orgs    <- members (composite FK, CASCADE)
//   notes   (no FK at all; control for the normal case)
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

const step2 = process.env.STEP === '2';
const nn = (name: string) => (step2 ? text(name).notNull().default('') : text(name));

function userTable(name: string) {
  return sqliteTable(name, {
    id: integer('id').primaryKey({ autoIncrement: true }),
    email: text('email').notNull().unique(),
    displayName: nn('display_name'),
  });
}

export const usersC = userTable('users_c');
export const postsC = sqliteTable('posts_c', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersC.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
}, (t) => [index('posts_c_user_idx').on(t.userId)]);
export const commentsC = sqliteTable('comments_c', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  postId: integer('post_id').notNull().references(() => postsC.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
});

export const usersN = userTable('users_n');
export const postsN = sqliteTable('posts_n', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').references(() => usersN.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
});

export const usersR = userTable('users_r');
export const postsR = sqliteTable('posts_r', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersR.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
});

export const usersA = userTable('users_a');
export const postsA = sqliteTable('posts_a', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersA.id),
  title: text('title').notNull(),
});

export const nodes = sqliteTable('nodes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  parentId: integer('parent_id').references((): AnySQLiteColumn => nodes.id, { onDelete: 'cascade' }),
  label: nn('label'),
});

export const orgs = sqliteTable('orgs', {
  tenant: text('tenant').notNull(),
  code: text('code').notNull(),
  name: nn('name'),
}, (t) => [primaryKey({ columns: [t.tenant, t.code] })]);
export const members = sqliteTable('members', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tenant: text('tenant').notNull(),
  orgCode: text('org_code').notNull(),
  name: text('name').notNull(),
}, (t) => [foreignKey({ columns: [t.tenant, t.orgCode], foreignColumns: [orgs.tenant, orgs.code] }).onDelete('cascade')]);

export const notes = sqliteTable('notes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  body: nn('body'),
});
