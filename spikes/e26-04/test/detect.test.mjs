// Unit tests for the rebuild/FK detector. No wrangler needed: `node --test test/detect.test.mjs`
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { dependentsOf, detect, fksFromCreateTableSql, fksFromDrizzleSnapshot, fksFromPragmaRows } from '../lib/detect.mjs';
import { backupEmptyRestore, legacyRename, metricGuard, naive, rebuildBlocks } from '../lib/recipes.mjs';

const GEN = join(import.meta.dirname, '..', 'results', 'drizzle-generated');
const INIT = readFileSync(join(GEN, '0_init.sql'), 'utf8');
const REBUILD = readFileSync(join(GEN, '1_not_null.sql'), 'utf8');
const SNAP = JSON.parse(readFileSync(join(GEN, '0_init.snapshot.json'), 'utf8'));
const FKS = fksFromDrizzleSnapshot(SNAP);
const BLOCKS = rebuildBlocks(REBUILD);
const codes = (r) => r.findings.map((f) => f.code);
const sortFks = (a) => [...a].map((e) => `${e.table}->${e.parent}:${e.onDelete}`).sort();

test('FK graph: drizzle snapshot and CREATE TABLE parsing agree (composite, self, SET NULL, RESTRICT, NO ACTION)', () => {
  assert.deepEqual(sortFks(fksFromCreateTableSql(INIT)), sortFks(FKS));
  assert.deepEqual(sortFks(FKS), [
    'comments_c->posts_c:CASCADE', 'members->orgs:CASCADE', 'nodes->nodes:CASCADE', 'posts_a->users_a:NO ACTION',
    'posts_c->users_c:CASCADE', 'posts_n->users_n:SET NULL', 'posts_r->users_r:RESTRICT',
  ]);
  assert.deepEqual(dependentsOf('users_c', FKS), ['posts_c', 'comments_c']);
  assert.deepEqual(dependentsOf('nodes', FKS), []);
});

test('FK graph from PRAGMA foreign_key_list rows (composite FK collapses to one edge)', () => {
  const rows = [
    { tbl: 'members', id: 0, seq: 0, table: 'orgs', from: 'tenant', to: 'tenant', on_delete: 'CASCADE' },
    { tbl: 'members', id: 0, seq: 1, table: 'orgs', from: 'org_code', to: 'code', on_delete: 'CASCADE' },
  ];
  assert.deepEqual(fksFromPragmaRows(rows), [{ table: 'members', parent: 'orgs', onDelete: 'CASCADE' }]);
});

test('drizzle-kit generated rebuild migration is dangerous and names every FK parent, not the FK-less table', () => {
  const r = detect(REBUILD, { fks: FKS });
  assert.equal(r.classification, 'dangerous');
  const dropped = r.findings.filter((f) => f.code === 'DROP_FK_PARENT').map((f) => f.table).sort();
  // nodes: the self FK of drizzle's `__new_nodes` references `nodes`, so DROP TABLE nodes cascades into the copy
  assert.deepEqual(dropped, ['nodes', 'orgs', 'users_a', 'users_c', 'users_n', 'users_r']);
  assert.ok(codes(r).includes('FOREIGN_KEYS_OFF_NOOP'));
  const users_c = r.findings.find((f) => f.table === 'users_c');
  assert.deepEqual(users_c.children, [{ table: 'posts_c', onDelete: 'CASCADE' }]);
});

test('rebuild of a table without FK references is safe (only the informational no-op PRAGMA finding)', () => {
  const r = detect(naive(BLOCKS.get('notes')), { fks: FKS });
  assert.equal(r.classification, 'safe');
  assert.deepEqual(codes(r), ['FOREIGN_KEYS_OFF_NOOP']);
});

test('defer_foreign_keys=ON does not make the rebuild safe; defer OFF is flagged', () => {
  assert.equal(detect(naive(BLOCKS.get('users_c'), { deferOn: true }), { fks: FKS }).classification, 'dangerous');
  const r = detect(naive(BLOCKS.get('users_a'), { deferOn: true, deferOffAtEnd: true }), { fks: FKS });
  assert.ok(codes(r).includes('DEFER_OFF'));
});

test('rename-away recipe (R1): renaming a parent rewrites child FKs, so dropping the renamed table is dangerous', () => {
  const r = detect(legacyRename(BLOCKS.get('users_c')), { fks: FKS });
  assert.equal(r.classification, 'dangerous');
  const f = r.findings.find((x) => x.code === 'DROP_FK_PARENT');
  assert.equal(f.table, '__old_users_c');
  // without the legacy pragma the same shape is still caught
  const plain = 'ALTER TABLE `users_c` RENAME TO `__old_users_c`;\nCREATE TABLE `users_c` (`id` integer PRIMARY KEY);\nINSERT INTO `users_c` SELECT `id` FROM `__old_users_c`;\nDROP TABLE `__old_users_c`;';
  assert.ok(codes(detect(plain, { fks: FKS })).includes('DROP_FK_PARENT'));
});

test('safe recipe (R2) for every parent is classified requires_trial, with no hazard', () => {
  for (const p of ['users_c', 'users_n', 'users_r', 'users_a', 'nodes', 'orgs', 'notes']) {
    const sql = backupEmptyRestore(BLOCKS.get(p), dependentsOf(p, FKS), { guard: metricGuard({ [`${p}.rows`]: `SELECT count(*) FROM \`${p}\`` }) });
    const r = detect(sql, { fks: FKS });
    assert.equal(r.classification, 'requires_trial', `${p}: ${JSON.stringify(r.findings)}`);
  }
});

test('R2 variants that lose data or drop the guards are dangerous', () => {
  const b = BLOCKS.get('users_c');
  const deps = dependentsOf('users_c', FKS);
  assert.ok(codes(detect(backupEmptyRestore(b, deps, { skipRestore: ['comments_c'] }), { fks: FKS })).includes('BACKUP_NOT_RESTORED'));
  const noDefer = backupEmptyRestore(b, deps).replace('PRAGMA defer_foreign_keys=ON;', '');
  assert.ok(codes(detect(noDefer, { fks: FKS })).includes('NO_DEFER'));
  const noGuard = backupEmptyRestore(b, deps).replace(/INSERT INTO `__e26_04_fk_guard`[^\n]*/, 'SELECT 1;');
  assert.ok(codes(detect(noGuard, { fks: FKS })).includes('NO_FK_GUARD'));
  // emptying a dependent without backing it up first
  const noBackup = backupEmptyRestore(b, deps).replace(/CREATE TABLE `__bak_comments_c`[^\n]*/, 'SELECT 1;');
  assert.equal(detect(noBackup, { fks: FKS }).classification, 'dangerous');
});

test('ordinary migrations: add column / create index / drop child / drop parent after its children are dropped', () => {
  const ok = [
    'ALTER TABLE `users_c` ADD `age` integer;',
    'CREATE INDEX `users_c_email_idx` ON `users_c` (`email`);',
    'DROP TABLE `comments_c`;',
    'DROP TABLE `comments_c`;\n--> statement-breakpoint\nDROP TABLE `posts_c`;\n--> statement-breakpoint\nDROP TABLE `users_c`;',
    'CREATE TABLE `t` (`id` integer PRIMARY KEY);\n--> statement-breakpoint\nCREATE TABLE `u` (`t_id` integer REFERENCES `t`(`id`) ON DELETE CASCADE);\n--> statement-breakpoint\nDROP TABLE `t`;',
  ];
  for (const sql of ok) assert.equal(detect(sql, { fks: FKS }).classification, 'safe', sql);
  assert.equal(detect('DROP TABLE `users_c`;', { fks: FKS }).classification, 'dangerous');
  assert.equal(detect('DELETE FROM `users_n`;', { fks: FKS }).classification, 'dangerous');
});

test('unknown when the FK graph is missing, for triggers, writable_schema and unparseable SQL', () => {
  assert.equal(detect('DROP TABLE `x`;', { fks: null }).classification, 'unknown');
  assert.equal(detect('CREATE TRIGGER t AFTER DELETE ON a BEGIN DELETE FROM b; END;', { fks: FKS }).classification, 'unknown');
  assert.equal(detect('PRAGMA writable_schema=ON;', { fks: FKS }).classification, 'unknown');
  assert.equal(detect("INSERT INTO notes (body) VALUES ('unterminated);", { fks: FKS }).classification, 'unknown');
});

test('review finding: schema-qualified names, CTE-prefixed DML and REPLACE are never safe', () => {
  const cls = (sql) => detect(sql, { fks: FKS }).classification;
  // schema-qualified parent (main.) is resolved to the parent
  assert.equal(cls('DROP TABLE main.users_c;'), 'dangerous');
  assert.equal(cls('DROP TABLE `main`.`users_c`;'), 'dangerous');
  assert.equal(cls('DELETE FROM main.users_c;'), 'dangerous');
  assert.ok(codes(detect('DROP TABLE main.users_c;', { fks: FKS })).includes('DROP_FK_PARENT'));
  // other schemas are not analysed
  assert.equal(cls('DROP TABLE temp.users_c;'), 'unknown');
  // statement forms the detector does not recognise are unknown, not safe
  assert.equal(cls('WITH x AS (SELECT 1) DELETE FROM users_c;'), 'unknown');
  assert.equal(cls('DELETE FROM users_n RETURNING id;'), 'unknown');
  assert.equal(cls('VACUUM;'), 'unknown');
  assert.equal(cls('CREATE VIRTUAL TABLE f USING fts5(body);'), 'unknown');
  // REPLACE conflict resolution on a parent deletes the replaced row and runs ON DELETE (results/replace-probe.json)
  for (const sql of [
    "INSERT OR REPLACE INTO users_c VALUES (1, 'x');",
    "REPLACE INTO `users_c` VALUES (1, 'x');",
    "REPLACE INTO main.users_c VALUES (1, 'x');",
    'UPDATE OR REPLACE users_c SET id = 1 WHERE id = 2;',
  ]) {
    const r = detect(sql, { fks: FKS });
    assert.equal(r.classification, 'dangerous', sql);
    assert.ok(codes(r).includes('REPLACE_FK_PARENT'), sql);
  }
  // REPLACE into a child (no table references it) or into a parent created empty in this migration is not a hazard
  assert.equal(cls("INSERT OR REPLACE INTO comments_c VALUES (1, 1, 'x');"), 'safe');
  assert.equal(cls('CREATE TABLE `p` (`id` integer PRIMARY KEY);\n--> statement-breakpoint\nCREATE TABLE `k` (`p_id` integer REFERENCES `p`(`id`) ON DELETE CASCADE);\n--> statement-breakpoint\nREPLACE INTO `p` VALUES (1);'), 'safe');
  // UPDATE / upsert of a referenced table: ON UPDATE actions are not modelled -> unknown
  assert.equal(cls("UPDATE users_c SET email = 'x' WHERE id = 1;"), 'unknown');
  assert.equal(cls("INSERT INTO users_c VALUES (1, 'x') ON CONFLICT(id) DO UPDATE SET email = excluded.email;"), 'unknown');
  // recognised benign forms stay safe
  for (const sql of [
    'ALTER TABLE `users_c` RENAME COLUMN `email` TO `mail`;',
    'ALTER TABLE `notes` DROP COLUMN `body`;',
    'CREATE UNIQUE INDEX `u` ON `users_c` (`email`);',
    'DROP INDEX `u`;',
    "UPDATE notes SET body = 'x';",
    'PRAGMA foreign_key_check;',
  ]) assert.equal(cls(sql), 'safe', sql);
  // ALTER TABLE ADD COLUMN ... REFERENCES adds an edge to the graph
  assert.equal(cls('ALTER TABLE `notes` ADD `owner` integer REFERENCES `orgs`(`tenant`) ON DELETE CASCADE;\n--> statement-breakpoint\nDROP TABLE `orgs`;'), 'dangerous');
});

test('no false negative on the measured scenarios: every migration that lost or changed rows is dangerous', { skip: !existsSync(join(GEN, '..', 'results.json')) }, () => {
  const { results } = JSON.parse(readFileSync(join(GEN, '..', 'results.json'), 'utf8'));
  let lossy = 0;
  for (const r of results) {
    const sql = readFileSync(join(GEN, '..', 'migrations', `${r.id}.sql`), 'utf8');
    const verdict = detect(sql, { fks: FKS }).classification;
    assert.equal(verdict, r.detector.classification, `${r.id}: recorded verdict differs`);
    if (r.apply.exit === 0 && (r.diff.lostRows > 0 || r.diff.changedRows > 0)) {
      lossy += 1;
      assert.equal(verdict, 'dangerous', `${r.id} lost/changed rows but was classified ${verdict}`);
    }
  }
  assert.ok(lossy >= 10, `expected the measured set to contain the lossy cases, got ${lossy}`);
});
