// E26-04 experiment runner: table rebuild of FK parents on Wrangler local D1.
//   cd spikes/e26-04 && npm ci --ignore-scripts && node run.mjs [filter]
// Each scenario gets its own local D1 (.work/<scenario>/state): init + seed migrations are applied, a snapshot is taken,
// the rebuild migration is applied with `wrangler d1 migrations apply --local`, and a second snapshot is compared.
// Writes results/results.json, results/summary.md and results/migrations/<scenario>.sql. Local only, no Cloudflare login.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { createScenario, lastError, scrub, SPIKE_DIR, WORK_DIR } from './lib/d1local.mjs';
import { backupEmptyRestore, legacyRename, metricGuard, naive, rebuildBlocks } from './lib/recipes.mjs';
import { dependentsOf, detect, fksFromDrizzleSnapshot } from './lib/detect.mjs';

const RESULTS = join(SPIKE_DIR, 'results');
const filter = process.argv[2] ?? '';

// ---------- 1. drizzle-kit generation (init, then NOT NULL on one column of every parent = rebuild) ----------
function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd: SPIKE_DIR, env: { ...process.env, ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
  });
}
const KIT = join(SPIKE_DIR, 'node_modules', '.bin', 'drizzle-kit');
const drizzleOut = join(WORK_DIR, 'drizzle', 'migrations');
rmSync(join(WORK_DIR, 'drizzle'), { recursive: true, force: true });
const g1 = await run(KIT, ['generate', '--name', 'init'], { STEP: '1' });
await new Promise((r) => setTimeout(r, 1100)); // distinct second => distinct timestamp prefix (E26-03 K1)
const g2 = await run(KIT, ['generate', '--name', 'not_null', '--output', 'json'], { STEP: '2' });
const genDirs = readdirSync(drizzleOut).sort();
if (g1.code !== 0 || g2.code !== 0 || genDirs.length !== 2) throw new Error(`drizzle-kit generate failed:\n${g1.out}\n${g2.out}`);
const INIT_SQL = readFileSync(join(drizzleOut, genDirs[0], 'migration.sql'), 'utf8');
const REBUILD_SQL = readFileSync(join(drizzleOut, genDirs[1], 'migration.sql'), 'utf8');
const SNAP_INIT = JSON.parse(readFileSync(join(drizzleOut, genDirs[0], 'snapshot.json'), 'utf8'));
rmSync(join(RESULTS, 'drizzle-generated'), { recursive: true, force: true });
mkdirSync(join(RESULTS, 'drizzle-generated'), { recursive: true });
for (const [i, d] of genDirs.entries()) {
  cpSync(join(drizzleOut, d, 'migration.sql'), join(RESULTS, 'drizzle-generated', `${i}_${d.replace(/^\d+_/, '')}.sql`));
  cpSync(join(drizzleOut, d, 'snapshot.json'), join(RESULTS, 'drizzle-generated', `${i}_${d.replace(/^\d+_/, '')}.snapshot.json`));
}
writeFileSync(join(RESULTS, 'drizzle-generated', 'generate-output.log'), `$ STEP=1 drizzle-kit generate --name init\n${scrub(g1.out)}\n$ STEP=2 drizzle-kit generate --name not_null --output json\n${scrub(g2.out)}\n`);
const BLOCKS = rebuildBlocks(REBUILD_SQL);
const FKS = fksFromDrizzleSnapshot(SNAP_INIT);

// ---------- 2. fixture data ----------
const SEED = `INSERT INTO users_c (id, email, display_name) VALUES (1,'u1@example.test','U1'),(2,'u2@example.test','U2'),(3,'u3@example.test','U3');
INSERT INTO posts_c (id, user_id, title) VALUES (1,1,'c-p1'),(2,1,'c-p2'),(3,2,'c-p3'),(4,3,'c-p4');
INSERT INTO comments_c (id, post_id, body) VALUES (1,1,'c1'),(2,1,'c2'),(3,3,'c3');
INSERT INTO users_n (id, email, display_name) VALUES (1,'n1@example.test','N1'),(2,'n2@example.test','N2');
INSERT INTO posts_n (id, user_id, title) VALUES (1,1,'n-p1'),(2,2,'n-p2'),(3,NULL,'n-p3');
INSERT INTO users_r (id, email, display_name) VALUES (1,'r1@example.test','R1'),(2,'r2@example.test','R2');
INSERT INTO posts_r (id, user_id, title) VALUES (1,1,'r-p1'),(2,2,'r-p2');
INSERT INTO users_a (id, email, display_name) VALUES (1,'a1@example.test','A1'),(2,'a2@example.test','A2');
INSERT INTO posts_a (id, user_id, title) VALUES (1,1,'a-p1'),(2,2,'a-p2');
INSERT INTO nodes (id, parent_id, label) VALUES (1,NULL,'root'),(2,1,'child-a'),(3,1,'child-b'),(4,2,'grandchild');
INSERT INTO orgs (tenant, code, name) VALUES ('t1','a','T1A'),('t1','b','T1B'),('t2','a','T2A');
INSERT INTO members (id, tenant, org_code, name) VALUES (1,'t1','a','m1'),(2,'t1','a','m2'),(3,'t1','b','m3'),(4,'t2','a','m4');
INSERT INTO notes (id, body) VALUES (1,'x'),(2,'y'),(3,'z');
`;
const TABLES = {
  users_c: 'id', posts_c: 'id', comments_c: 'id', users_n: 'id', posts_n: 'id', users_r: 'id', posts_r: 'id',
  users_a: 'id', posts_a: 'id', nodes: 'id', orgs: 'tenant, code', members: 'id', notes: 'id',
};
const PARENTS = ['users_c', 'users_n', 'users_r', 'users_a', 'nodes', 'orgs', 'notes'];
const NOT_NULL_COL = { users_c: 'display_name', users_n: 'display_name', users_r: 'display_name', users_a: 'display_name', nodes: 'label', orgs: 'name', notes: 'body' };
/** Row-preservation metrics asserted by the guard: row counts of the table and its dependents, plus non-NULL FK values for SET NULL children. */
function metricsFor(p) {
  const m = {};
  for (const t of [p, ...dependentsOf(p, FKS)]) m[`${t}.rows`] = `SELECT count(*) FROM \`${t}\``;
  for (const e of FKS) if (e.parent === p && e.onDelete === 'SET NULL') m[`${e.table}.fk_nonnull`] = `SELECT count(*) FROM \`${e.table}\` WHERE \`user_id\` IS NOT NULL`;
  if (p === 'nodes') m['nodes.parent_nonnull'] = 'SELECT count(parent_id) FROM `nodes`';
  return m;
}

// ---------- 3. scenarios ----------
const scenarios = [];
for (const p of PARENTS) {
  const b = BLOCKS.get(p);
  const deps = dependentsOf(p, FKS);
  scenarios.push({ id: `R0-naive-${p}`, parent: p, recipe: 'R0 drizzle-kit output as generated', sql: naive(b) });
  scenarios.push({ id: `R0d-defer-${p}`, parent: p, recipe: 'R0 + PRAGMA defer_foreign_keys=ON first', sql: naive(b, { deferOn: true }) });
  scenarios.push({ id: `R1-legacy-rename-${p}`, parent: p, recipe: 'R1 legacy_alter_table=ON, rename old away, create, copy, drop old', sql: legacyRename(b) });
  scenarios.push({ id: `R2-safe-${p}`, parent: p, recipe: 'R2 backup -> empty -> rebuild -> restore, defer, FK guard, row guard', sql: backupEmptyRestore(b, deps, { guard: metricGuard(metricsFor(p)) }) });
}
const bc = BLOCKS.get('users_c');
const depsC = dependentsOf('users_c', FKS);
scenarios.push(
  { id: 'R0do-defer-off-users_a', parent: 'users_a', recipe: 'R0 + defer ON first + defer OFF last (old D1 docs pattern)', sql: naive(BLOCKS.get('users_a'), { deferOn: true, deferOffAtEnd: true }) },
  { id: 'R0do-defer-off-users_c', parent: 'users_c', recipe: 'R0 + defer ON first + defer OFF last (old D1 docs pattern)', sql: naive(bc, { deferOn: true, deferOffAtEnd: true }) },
  { id: 'R0g-guard-users_c', parent: 'users_c', recipe: 'R0 + row guard only', sql: naive(bc, { guard: metricGuard(metricsFor('users_c')) }) },
  { id: 'R0g-guard-users_n', parent: 'users_n', recipe: 'R0 + row guard only', sql: naive(BLOCKS.get('users_n'), { guard: metricGuard(metricsFor('users_n')) }) },
  { id: 'NEG-R2-lost-parent-row-users_c', parent: 'users_c', recipe: 'R2 whose restore drops parent id=1 (has children); row guard OFF, FK guard ON', sql: backupEmptyRestore(bc, depsC, { copyWhere: '`id` <> 1' }) },
  { id: 'NEG-R2-skip-restore-noguard-users_c', parent: 'users_c', recipe: 'R2 that forgets to restore comments_c; no row guard', sql: backupEmptyRestore(bc, depsC, { skipRestore: ['comments_c'] }) },
  { id: 'NEG-R2-skip-restore-guard-users_c', parent: 'users_c', recipe: 'R2 that forgets to restore comments_c; with row guard', sql: backupEmptyRestore(bc, depsC, { skipRestore: ['comments_c'], guard: metricGuard(metricsFor('users_c')) }) },
  { id: 'FAIL-R2-not-null-midway-users_c', parent: 'users_c', recipe: 'R2 where the restore hits NOT NULL (a NULL display_name exists)', seedExtra: "INSERT INTO users_c (id, email, display_name) VALUES (9,'u9@example.test',NULL);\nINSERT INTO posts_c (id, user_id, title) VALUES (9,9,'c-p9');\n", sql: backupEmptyRestore(bc, depsC, { guard: metricGuard(metricsFor('users_c')) }) },
  { id: 'FAIL-R0-not-null-midway-users_c', parent: 'users_c', recipe: 'R0 where the copy hits NOT NULL (a NULL display_name exists)', seedExtra: "INSERT INTO users_c (id, email, display_name) VALUES (9,'u9@example.test',NULL);\nINSERT INTO posts_c (id, user_id, title) VALUES (9,9,'c-p9');\n", sql: naive(bc) },
);
const POST = {
  'R2-safe-users_c': 'DELETE FROM users_c WHERE id = 1;\nSELECT (SELECT count(*) FROM posts_c) AS posts_c, (SELECT count(*) FROM comments_c) AS comments_c;',
  'R2-safe-users_n': 'DELETE FROM users_n WHERE id = 1;\nSELECT id, user_id FROM posts_n ORDER BY id;',
  'R2-safe-users_r': "SELECT 'restrict-probe' AS k;\nDELETE FROM users_r WHERE id = 1;",
  'R2-safe-nodes': 'DELETE FROM nodes WHERE id = 2;\nSELECT id FROM nodes ORDER BY id;',
  'R2-safe-orgs': "DELETE FROM orgs WHERE tenant = 't1' AND code = 'a';\nSELECT id FROM members ORDER BY id;",
  'R2-safe-users_a': "INSERT INTO posts_a (id, user_id, title) VALUES (99, 999, 'orphan');",
};

// ---------- 4. snapshot / diff ----------
const SNAP_SQL = [
  ...Object.entries(TABLES).map(([t, pk]) => `SELECT * FROM \`${t}\` ORDER BY ${pk};`),
  "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT IN ('d1_migrations', 'sqlite_sequence') ORDER BY name;",
  "SELECT m.name AS tbl, f.* FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY m.name, f.id, f.seq;",
  'SELECT * FROM pragma_foreign_key_check;',
  'SELECT name FROM d1_migrations ORDER BY id;',
  'SELECT * FROM pragma_foreign_keys;',
].join('\n');
async function snapshot(s) {
  const r = await s.query(SNAP_SQL);
  if (!r.ok) return { error: r.error };
  const n = Object.keys(TABLES).length;
  const tables = {};
  Object.keys(TABLES).forEach((t, i) => (tables[t] = r.results[i]));
  return { tables, schema: r.results[n], fkList: r.results[n + 1], fkCheck: r.results[n + 2], migrations: r.results[n + 3].map((x) => x.name), foreignKeys: r.results[n + 4][0]?.foreign_keys };
}
const pkOf = (t, row) => TABLES[t].split(',').map((c) => row[c.trim()]).join('|');
function diff(before, after, parent) {
  const tables = {};
  let lost = 0;
  let changed = 0;
  for (const t of Object.keys(TABLES)) {
    const b = new Map(before.tables[t].map((r) => [pkOf(t, r), r]));
    const a = new Map(after.tables[t].map((r) => [pkOf(t, r), r]));
    const lostPks = [...b.keys()].filter((k) => !a.has(k));
    const addedPks = [...a.keys()].filter((k) => !b.has(k));
    const changedRows = [...b.keys()].filter((k) => a.has(k) && JSON.stringify(b.get(k)) !== JSON.stringify(a.get(k)))
      .map((k) => ({ pk: k, before: b.get(k), after: a.get(k) }));
    lost += lostPks.length;
    changed += changedRows.length;
    tables[t] = { before: b.size, after: a.size, lostPks, addedPks, changed: changedRows };
  }
  const sb = new Map(before.schema.map((r) => [r.name, r.sql]));
  const sa = new Map(after.schema.map((r) => [r.name, r.sql]));
  const schemaChanged = [...new Set([...sb.keys(), ...sa.keys()])].filter((k) => sb.get(k) !== sa.get(k)).sort();
  const fkListSame = JSON.stringify(before.fkList) === JSON.stringify(after.fkList);
  const newSql = sa.get(parent) ?? '';
  const constraintAdded = new RegExp(`\`${NOT_NULL_COL[parent]}\` text DEFAULT '' NOT NULL`).test(newSql);
  const schemaChangedSql = Object.fromEntries(schemaChanged.map((k) => [k, { before: sb.get(k) ?? null, after: sa.get(k) ?? null }]));
  return { lostRows: lost, changedRows: changed, tables, schemaChanged, schemaChangedSql, fkListSame, constraintAdded, fkCheckAfter: after.fkCheck };
}

// ---------- 5. run ----------
async function runScenario(sc) {
  const s = createScenario(sc.id);
  s.addMigration('init', INIT_SQL);
  s.addMigration('seed', SEED + (sc.seedExtra ?? ''));
  const a1 = await s.apply();
  if (a1.code !== 0) return { ...meta(sc), error: `init/seed failed: ${lastError(a1.out)}` };
  const before = await snapshot(s);
  s.addMigration(`rebuild_${sc.parent}`, sc.sql);
  const detector = detect(sc.sql, { fks: FKS });
  const a2 = await s.apply();
  const after = await snapshot(s);
  const res = {
    ...meta(sc),
    detector: { classification: detector.classification, codes: [...new Set(detector.findings.map((f) => f.code))] },
    apply: { exit: a2.code, error: a2.code === 0 ? null : lastError(a2.out), recorded: after.migrations?.includes(`0003_rebuild_${sc.parent}/migration.sql`) ?? null },
    foreignKeysAfter: after.foreignKeys,
    diff: before.error || after.error ? { error: before.error ?? after.error } : diff(before, after, sc.parent),
  };
  if (POST[sc.id] && a2.code === 0) {
    const q = await s.query(POST[sc.id]);
    res.post = { sql: POST[sc.id], ok: q.ok, results: q.ok ? q.results : undefined, error: q.ok ? undefined : q.error };
  }
  return res;
}
const meta = (sc) => ({ id: sc.id, parent: sc.parent, recipe: sc.recipe });

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
      process.stderr.write(`[${i + 1}/${items.length}] ${items[i].id}: ${JSON.stringify(out[i].apply ?? out[i].error)}\n`);
    }
  }));
  return out;
}

// ---------- 6. probes: what the PRAGMAs do inside a migration and in d1 execute ----------
async function probes() {
  const s = createScenario('PROBE-pragmas');
  s.addMigration('probe', `CREATE TABLE probe (k TEXT, v);
INSERT INTO probe SELECT 'foreign_keys at start', foreign_keys FROM pragma_foreign_keys;
PRAGMA foreign_keys=OFF;
INSERT INTO probe SELECT 'foreign_keys after OFF', foreign_keys FROM pragma_foreign_keys;
INSERT INTO probe SELECT 'defer_foreign_keys at start', defer_foreign_keys FROM pragma_defer_foreign_keys;
PRAGMA defer_foreign_keys=ON;
INSERT INTO probe SELECT 'defer_foreign_keys after ON', defer_foreign_keys FROM pragma_defer_foreign_keys;
PRAGMA legacy_alter_table=ON;
INSERT INTO probe SELECT 'legacy_alter_table after ON', legacy_alter_table FROM pragma_legacy_alter_table;
INSERT INTO probe SELECT 'pragma_foreign_key_check rows', count(*) FROM pragma_foreign_key_check;
`);
  const a = await s.apply();
  const q1 = await s.query('SELECT * FROM probe;');
  const q2 = await s.query('PRAGMA foreign_keys;\nPRAGMA defer_foreign_keys;\nPRAGMA legacy_alter_table;');
  const q3 = await s.query('PRAGMA foreign_keys=OFF;\nPRAGMA foreign_keys;');
  // A deferred FK violation left at the end of a migration (no rebuild involved): how does the commit fail?
  const s2 = createScenario('PROBE-deferred-violation');
  s2.addMigration('init', 'CREATE TABLE p (id integer PRIMARY KEY);\nCREATE TABLE c (id integer PRIMARY KEY, p_id integer NOT NULL REFERENCES p(id));\n');
  await s2.apply();
  s2.addMigration('orphan_deferred', 'PRAGMA defer_foreign_keys=ON;\nINSERT INTO c (id, p_id) VALUES (1, 999);\n');
  const d1 = await s2.apply();
  const d1rows = await s2.query('SELECT count(*) AS n FROM c;\nSELECT name FROM d1_migrations ORDER BY id;');
  // an immediate (non-deferred) violation in a migration, on a fresh DB (s2 still has the failed migration pending)
  const s3 = createScenario('PROBE-immediate-violation');
  s3.addMigration('init', 'CREATE TABLE p (id integer PRIMARY KEY);\nCREATE TABLE c (id integer PRIMARY KEY, p_id integer NOT NULL REFERENCES p(id));\n');
  await s3.apply();
  s3.addMigration('orphan_immediate', 'INSERT INTO c (id, p_id) VALUES (2, 999);\n');
  const d3 = await s3.apply();
  const d3x = await s3.query('PRAGMA defer_foreign_keys=ON;\nINSERT INTO c (id, p_id) VALUES (3, 999);');
  return {
    deferredViolationAtCommit: { exit: d1.code, error: lastError(d1.out), after: d1rows.results },
    immediateViolationFreshDb: { exit: d3.code, error: lastError(d3.out) },
    deferredViolationViaD1Execute: d3x.ok ? d3x.results : d3x.error,
    migrationApplyExit: a.code,
    insideMigration: q1.results?.[0],
    nextExecuteDefaults: q2.results,
    executeForeignKeysOffThenRead: q3.results ?? q3.error,
  };
}

const t0 = Date.now();
const selected = scenarios.filter((s) => s.id.includes(filter));
const probe = !filter || filter === 'PROBES' ? await probes() : null;
const results = await pool(selected, 4, runScenario);
mkdirSync(join(RESULTS, 'migrations'), { recursive: true });
for (const sc of selected) writeFileSync(join(RESULTS, 'migrations', `${sc.id}.sql`), sc.sql);
const versions = {
  node: process.version,
  wrangler: JSON.parse(readFileSync(join(SPIKE_DIR, 'node_modules/wrangler/package.json'), 'utf8')).version,
  miniflare: JSON.parse(readFileSync(join(SPIKE_DIR, 'node_modules/miniflare/package.json'), 'utf8')).version,
  workerd: JSON.parse(readFileSync(join(SPIKE_DIR, 'node_modules/workerd/package.json'), 'utf8')).version,
  drizzleKit: JSON.parse(readFileSync(join(SPIKE_DIR, 'node_modules/drizzle-kit/package.json'), 'utf8')).version,
  drizzleOrm: JSON.parse(readFileSync(join(SPIKE_DIR, 'node_modules/drizzle-orm/package.json'), 'utf8')).version,
};
const doc = { generatedAt: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), versions, probe, results };
const file = filter ? join(RESULTS, `results-${filter}.json`) : join(RESULTS, 'results.json');
writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
writeFileSync(join(RESULTS, filter ? `summary-${filter}.md` : 'summary.md'), summary(doc));
console.log(summary(doc));

function summary(d) {
  const rows = d.results.map((r) => {
    if (r.error) return `| ${r.id} | ERROR ${r.error} |||||||`;
    const df = r.diff;
    const kids = Object.entries(df.tables ?? {}).filter(([t, v]) => t !== r.parent && (v.lostPks.length || v.changed.length)).map(([t, v]) => `${t} ${v.before}->${v.after}${v.changed.length ? ` (${v.changed.length} changed)` : ''}`).join(', ');
    const p = df.tables?.[r.parent];
    return `| ${r.id} | ${r.apply.exit === 0 ? 'ok' : `exit ${r.apply.exit}: ${(r.apply.error ?? '').slice(0, 110)}`} | ${p ? `${p.before}->${p.after}` : ''} | ${kids || 'none'} | ${df.lostRows} / ${df.changedRows} | ${df.constraintAdded} | ${df.fkListSame} | ${df.fkCheckAfter?.length ?? ''} | ${r.detector.classification} (${r.detector.codes.join(',')}) |`;
  });
  return [
    `# E26-04 results (${d.generatedAt}, ${d.seconds}s)`,
    '',
    '```json',
    JSON.stringify({ versions: d.versions, probe: d.probe }, null, 2),
    '```',
    '',
    '| scenario | apply | parent rows | dependents lost/changed | lost / changed rows (all tables) | NOT NULL added | FK list same | fk_check rows | detector |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    ...d.results.filter((r) => r.post).map((r) => `- post-check ${r.id}: \`${r.post.sql.replace(/\n/g, ' ')}\` -> ${r.post.ok ? JSON.stringify(r.post.results) : `ERROR ${r.post.error}`}`),
    '',
  ].join('\n');
}
