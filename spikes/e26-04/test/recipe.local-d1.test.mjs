// Integration test on Wrangler local D1 (needs `npm ci --ignore-scripts` in spikes/e26-04; ~30 s; local only):
//   node --test test/recipe.local-d1.test.mjs
// Shows that drizzle-kit's rebuild of a CASCADE parent loses child rows, and that the R2 recipe keeps every row,
// primary key and value, adds the new constraint, keeps the FK definitions, and still enforces FKs afterwards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createScenario } from '../lib/d1local.mjs';
import { dependentsOf, fksFromDrizzleSnapshot } from '../lib/detect.mjs';
import { backupEmptyRestore, metricGuard, naive, rebuildBlocks } from '../lib/recipes.mjs';

const GEN = join(import.meta.dirname, '..', 'results', 'drizzle-generated');
const INIT = readFileSync(join(GEN, '0_init.sql'), 'utf8');
const BLOCKS = rebuildBlocks(readFileSync(join(GEN, '1_not_null.sql'), 'utf8'));
const FKS = fksFromDrizzleSnapshot(JSON.parse(readFileSync(join(GEN, '0_init.snapshot.json'), 'utf8')));
const SEED = `INSERT INTO users_c (id, email, display_name) VALUES (1,'u1@example.test','U1'),(2,'u2@example.test','U2'),(3,'u3@example.test','U3');
INSERT INTO posts_c (id, user_id, title) VALUES (1,1,'p1'),(2,1,'p2'),(3,2,'p3'),(4,3,'p4');
INSERT INTO comments_c (id, post_id, body) VALUES (1,1,'c1'),(2,1,'c2'),(3,3,'c3');
INSERT INTO nodes (id, parent_id, label) VALUES (1,NULL,'root'),(2,1,'a'),(3,1,'b'),(4,2,'aa');
`;
const DUMP = 'SELECT * FROM users_c ORDER BY id;\nSELECT * FROM posts_c ORDER BY id;\nSELECT * FROM comments_c ORDER BY id;\nSELECT * FROM nodes ORDER BY id;\n'
  + "SELECT m.name AS tbl, f.* FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY 1, f.id, f.seq;\n"
  + 'SELECT * FROM pragma_foreign_key_check;\n'
  + "SELECT name, sql FROM sqlite_master WHERE name IN ('users_c', 'nodes') ORDER BY name;";

async function setup(name) {
  const s = createScenario(`test-${name}`);
  s.addMigration('init', INIT);
  s.addMigration('seed', SEED);
  assert.equal((await s.apply()).code, 0);
  const before = await s.query(DUMP);
  assert.ok(before.ok, before.error);
  return { s, before: before.results };
}

test('drizzle-kit rebuild (R0) of a CASCADE parent silently deletes child rows on local D1', async () => {
  const { s, before } = await setup('r0');
  s.addMigration('rebuild', naive(BLOCKS.get('users_c')));
  const a = await s.apply();
  assert.equal(a.code, 0, 'the migration itself succeeds (no error, no warning)');
  const after = (await s.query(DUMP)).results;
  assert.deepEqual(after[0], before[0], 'parent rows are copied');
  assert.equal(before[1].length, 4);
  assert.equal(after[1].length, 0, 'posts_c lost every row (ON DELETE CASCADE from DROP TABLE users_c)');
  assert.equal(after[2].length, 0, 'comments_c lost every row (transitive CASCADE)');
  assert.deepEqual(after[5], [], 'foreign_key_check is empty, so it cannot detect the loss');
});

test('R2 (backup -> empty -> rebuild -> restore) keeps rows, PKs, values and FK definitions, and adds the constraint', async () => {
  const { s, before } = await setup('r2');
  const guard = (p) => metricGuard(Object.fromEntries([p, ...dependentsOf(p, FKS)].map((t) => [`${t}.rows`, `SELECT count(*) FROM \`${t}\``])));
  s.addMigration('rebuild_users_c', backupEmptyRestore(BLOCKS.get('users_c'), dependentsOf('users_c', FKS), { guard: guard('users_c') }));
  s.addMigration('rebuild_nodes', backupEmptyRestore(BLOCKS.get('nodes'), dependentsOf('nodes', FKS), { guard: guard('nodes') }));
  const a = await s.apply();
  assert.equal(a.code, 0, a.out);
  const after = (await s.query(DUMP)).results;
  for (const i of [0, 1, 2, 3]) assert.deepEqual(after[i], before[i], `table #${i}: same rows, PKs and values`);
  assert.deepEqual(after[4], before[4], 'FK definitions (pragma_foreign_key_list) unchanged');
  assert.deepEqual(after[5], []);
  for (const row of after[6]) assert.match(row.sql, /DEFAULT '' NOT NULL/, `${row.name}: new NOT NULL constraint present`);
  // FKs still enforced and still CASCADE against the rebuilt parent
  const post = await s.query('DELETE FROM users_c WHERE id = 1;\nSELECT count(*) AS n FROM posts_c;\nSELECT count(*) AS n FROM comments_c;');
  assert.ok(post.ok, post.error);
  assert.equal(post.results[1][0].n, 2);
  assert.equal(post.results[2][0].n, 1);
  const orphan = await s.query("INSERT INTO posts_c (id, user_id, title) VALUES (99, 999, 'orphan');");
  assert.equal(orphan.ok, false, 'orphan insert must still be rejected');
});

test('R2 whose restore loses a parent row fails and rolls the whole migration back', async () => {
  const { s, before } = await setup('r2-neg');
  s.addMigration('rebuild_bad', backupEmptyRestore(BLOCKS.get('users_c'), dependentsOf('users_c', FKS), { copyWhere: '`id` <> 1' }));
  const a = await s.apply();
  assert.notEqual(a.code, 0);
  assert.match(a.out, /CHECK constraint failed: violations/);
  const after = (await s.query(DUMP)).results;
  for (const i of [0, 1, 2, 3]) assert.deepEqual(after[i], before[i], 'state unchanged after the failed migration');
  const hist = await s.query('SELECT count(*) AS n FROM d1_migrations;');
  assert.equal(hist.results[0][0].n, 2, 'the failed migration is not recorded');
});
