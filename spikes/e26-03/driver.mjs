// E26-03 AT03: behaviour of Drizzle's db.transaction() and db.batch() on a local D1 binding.
// Run from a variant folder (v045 or v1rc) after its migrations were applied with `wrangler d1 migrations apply --local`:
//   node ../driver.mjs
// The D1 binding comes from wrangler's getPlatformProxy (local Miniflare, same .wrangler/state as the CLI). No Cloudflare account.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const cwd = process.cwd();
const req = createRequire(join(cwd, 'package.json')); // resolve deps from the variant folder
const { getPlatformProxy } = await import(req.resolve('wrangler'));
const { drizzle } = await import(req.resolve('drizzle-orm/d1'));
const { integer, sqliteTable, text } = await import(req.resolve('drizzle-orm/sqlite-core'));
const { count, eq, sql } = await import(req.resolve('drizzle-orm'));
const ormVersion = JSON.parse(readFileSync(join(cwd, 'node_modules/drizzle-orm/package.json'), 'utf8')).version;

// Same tables as schema/step4.ts (the final state after all migrations).
const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull().default(''),
  createdAt: integer('created_at'),
});
const posts = sqliteTable('posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
});

const proxy = await getPlatformProxy({ configPath: join(cwd, 'wrangler.jsonc'), persist: true });
const db = drizzle(proxy.env.DB);
const out = { drizzleOrm: ormVersion, cases: [] };
const errText = (e) => {
  const parts = [];
  for (let c = e; c; c = c.cause) parts.push(`${c.constructor?.name ?? 'Error'}: ${c.message}`);
  return parts.join(' <- cause: ');
};
const countUsers = async (email) => (await db.select({ n: count() }).from(users).where(eq(users.email, email)))[0].n;
const countPosts = async () => (await db.select({ n: count() }).from(posts))[0].n;
async function record(name, fn, after) {
  const c = { name };
  try { c.result = await fn(); c.ok = true; } catch (e) { c.ok = false; c.error = errText(e); }
  if (after) c.after = await after();
  out.cases.push(c);
}

await db.delete(posts);
await db.delete(users);

// 1. Raw binding: D1 itself rejects BEGIN (reference for what Drizzle's transaction() sends).
await record('raw binding: prepare("BEGIN").run()', () => proxy.env.DB.prepare('BEGIN').run().then(() => 'ran'));

// 2. db.transaction() with a single insert.
await record(
  'db.transaction(): insert one user',
  () => db.transaction(async (tx) => { await tx.insert(users).values({ email: 'tx@example.test', displayName: 'tx' }); return 'committed'; }),
  async () => ({ usersWithTxEmail: await countUsers('tx@example.test') }),
);

// 3. db.transaction() that throws after an insert (would a rollback happen?).
await record(
  'db.transaction(): insert then throw',
  () => db.transaction(async (tx) => { await tx.insert(users).values({ email: 'tx-throw@example.test' }); throw new Error('deliberate'); }),
  async () => ({ usersWithTxThrowEmail: await countUsers('tx-throw@example.test') }),
);

// 4. db.batch() success: user + post.
await record(
  'db.batch(): insert user, insert post (valid)',
  async () => {
    const [u] = await db.batch([db.insert(users).values({ email: 'batch-ok@example.test', displayName: 'b' }).returning({ id: users.id })]);
    await db.batch([db.insert(posts).values({ userId: u[0].id, title: 'p1' }), db.insert(posts).values({ userId: u[0].id, title: 'p2' })]);
    return 'ok';
  },
  async () => ({ usersWithBatchOkEmail: await countUsers('batch-ok@example.test'), posts: await countPosts() }),
);

// 5. db.batch() atomicity: first insert valid, second violates UNIQUE(email).
await record(
  'db.batch(): valid insert + UNIQUE violation',
  () => db.batch([
    db.insert(users).values({ email: 'batch-a@example.test' }),
    db.insert(users).values({ email: 'batch-ok@example.test' }),
  ]),
  async () => ({ usersWithBatchAEmail: await countUsers('batch-a@example.test') }),
);

// 6. db.batch() atomicity: valid insert + FOREIGN KEY violation (post for a missing user).
await record(
  'db.batch(): valid insert + FOREIGN KEY violation',
  () => db.batch([
    db.insert(users).values({ email: 'batch-fk@example.test' }),
    db.insert(posts).values({ userId: 999999, title: 'orphan' }),
  ]),
  async () => ({ usersWithBatchFkEmail: await countUsers('batch-fk@example.test'), posts: await countPosts() }),
);

// 7. Reference: is foreign key enforcement on for the binding?
await record('PRAGMA foreign_keys', () => db.all(sql`PRAGMA foreign_keys`));

await proxy.dispose();
console.log(JSON.stringify(out, null, 2));
