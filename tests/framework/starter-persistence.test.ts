// E09-05: the persistence base of packages/starter (ADR-005, ADR-019, ADR-041), checked from the root without the
// starter's node_modules.
// AT02: no db.transaction, sql.raw or direct D1 binding call in the persistence sources (other than the forms
//       ADR-019 allows). This is a text search (the issue's "検索"); the type-aware check is the E29-07 prototype
//       run recorded in docs/framework/extraction-map.md, and the production checker is E29-02.
// AT03: the starter itself (everything outside test/) has no example business table and no seed data.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const STARTER = 'packages/starter';
const SKIP = new Set(['node_modules', 'dist', '.wrangler']);
// Output of the starter's own tools, ignored only at the starter root (`/test-results/` etc. in its .gitignore; the E2E
// report bundles the trace viewer's own JS). Skipping these names at every depth would hide a source directory such as
// `apps/api/src/logs/` from AT02 and AT03, as in starter-extraction.test.ts.
const SKIP_AT_ROOT = new Set(['storybook-static', 'logs', 'debug-storybook.log', 'test-results', 'playwright-report']);
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n) || (dir === STARTER && SKIP_AT_ROOT.has(n))) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [relative(STARTER, p).split(sep).join('/')];
  });
const files = walk(STARTER).sort();
const read = (f: string) => readFileSync(join(STARTER, f), 'utf8');
type Tree = Record<string, string>;

/** App sources in the ADR-041 layout: the starter's own and those of the fixture apps under test/fixtures/<app>/. */
const APP_SOURCE = /^(?:test\/fixtures\/[^/]+\/)?(?:apps\/api\/src|packages)\/.+/;
/** Test code of a module (`packages/modules/<m>/test/`) is not a persistence source. */
const isPersistenceSource = (f: string) => CODE.test(f) && APP_SOURCE.test(f) && !/\/test\//.test(f.replace(/^test\/fixtures\/[^/]+\//, ''));
/** ADR-019 D-3: sql fragments only in persistence adapters and Drizzle schema files (the modules' adapters). */
const SQL_ALLOWED = /^(?:test\/fixtures\/[^/]+\/)?packages\/modules\/[^/]+\/adapters\/(?!router\.ts)[^/]+\.ts$/;
/** The only file that may name the D1 binding type: the bindings. */
const D1_TYPE_ALLOWED = /^(?:test\/fixtures\/[^/]+\/)?apps\/api\/src\/bindings\.ts$/;
/** ADR-019 D-2 (a)/(e): the composition root, the only file that imports drizzle-orm/d1 and passes the binding. */
const COMPOSITION_ROOT = /^(?:test\/fixtures\/[^/]+\/)?apps\/api\/src\/composition\.ts$/;

function persistenceViolations(tree: Tree): string[] {
  const found: string[] = [];
  for (const [f, text] of Object.entries(tree)) {
    if (!isPersistenceSource(f)) continue;
    const code = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const hit = (rule: string, re: RegExp) => {
      if (re.test(code)) found.push(`${f}: ${rule}`);
    };
    hit('transaction', /\.transaction\s*\(/);
    hit('sql.raw', /\bsql\s*\.\s*raw\b/);
    hit('sql helper', /\bsql\s*\.\s*(?:identifier|join|empty|fromList|comment)\b|\.getSQL\s*\(|\.append\s*\(|\bnew\s+(?:SQL|Name)\s*\(/);
    hit('db.run/all/get/values', /\bdb\s*\.\s*(?:run|all|get|values)\s*\(/);
    hit('$client', /\$client\b/);
    hit('D1 binding call', /\.\s*(?:prepare|dump|withSession)\s*\(|\b(?:DB|database|d1|binding)\s*\.\s*exec\s*\(/i);
    hit('batch on something other than the Drizzle db', /(?<!\bdb)\s*\.\s*batch\s*\(/);
    hit('driver import', /from\s+["'](?:node:sqlite|better-sqlite3|sqlite3|bun:sqlite|@libsql\/client|pg|postgres|mysql2|miniflare|wrangler)["']/);
    if (!SQL_ALLOWED.test(f)) hit('sql tag outside a persistence adapter or schema', /\bsql\s*`/);
    if (!D1_TYPE_ALLOWED.test(f)) hit('D1 binding type', /\bD1(?:Database|DatabaseSession|PreparedStatement)\b/);
    // ADR-019 D-2 (e): the driver entry only in the composition root.
    if (!COMPOSITION_ROOT.test(f)) hit('drizzle-orm/d1 import', /["']drizzle-orm\/d1["']/);
  }
  return found;
}

/** The starter itself: everything outside test/ (fixtures and tests are not shipped as app content). */
const isStarterBody = (f: string) => !f.startsWith('test/') && !['package-lock.json', 'dependency-allowlist.json'].includes(f);
const stripComments = (text: string) => text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** `migrations/<14 digits>_init/migration.sql` with comments only, or its `snapshot.json` with an empty schema. */
function isEmptyInitialMigration(f: string, text: string): boolean {
  const m = /^migrations\/\d{14}_init\/(migration\.sql|snapshot\.json)$/.exec(f);
  if (m === null) return false;
  if (m[1] === 'migration.sql') return text.split('\n').every((line) => /^\s*(?:--.*)?$/.test(line));
  try {
    const snapshot = JSON.parse(text) as { ddl?: unknown };
    return Array.isArray(snapshot.ddl) && snapshot.ddl.length === 0;
  } catch {
    return false;
  }
}

function businessTablesAndSeeds(tree: Tree): string[] {
  const found: string[] = [];
  for (const [f, text] of Object.entries(tree)) {
    if (!isStarterBody(f)) continue;
    if (/(^|\/)(seeds?|fixtures?)(\/|\.|$)/i.test(f)) found.push(`${f}: seed or fixture file`);
    // E09-04: the initial migration starts the history without a table or a row (comments only, empty snapshot).
    const emptyMigration = isEmptyInitialMigration(f, text);
    if (/(^|\/)migrations\//.test(f) && !emptyMigration) found.push(`${f}: migration with a table or rows (the starter's only migration is the empty initial one)`);
    if (f.endsWith('.sql') && !emptyMigration) found.push(`${f}: SQL file`);
    if (!/\.(ts|tsx|js|mjs|cjs|json|jsonc|sql)$/.test(f)) continue;
    // Comments may point at the fixture (test/fixtures/booking); the code may not name an example business.
    const code = stripComments(text);
    if (/\b(?:sqliteTable|pgTable|mysqlTable)\s*\(/.test(code)) found.push(`${f}: table declaration`);
    if (/\bINSERT\s+(?:OR\s+\w+\s+)?INTO\b|\bCREATE\s+TABLE\b/i.test(code)) found.push(`${f}: SQL data or DDL`);
    if (/\.insert\s*\(/.test(code)) found.push(`${f}: insert`);
    if (/\b(?:[Bb]ooking|[Rr]eservation|[Cc]ustomer|[Pp]roduct)s?(?![a-z])|\b[Oo]rders(?![a-z])/.test(code)) found.push(`${f}: example business name`);
  }
  return found;
}

const tree: Tree = Object.fromEntries(files.filter((f) => CODE.test(f) || /\.(json|jsonc|sql)$/.test(f)).map((f) => [f, read(f)]));

describe('AT02: persistence sources use the ADR-019 forms only', () => {
  it('scans the starter and the booking fixture app', () => {
    const scanned = Object.keys(tree).filter(isPersistenceSource);
    expect(scanned).toContain('packages/platform/db/mutation-receipts.ts');
    expect(scanned).toContain('apps/api/src/composition.ts');
    expect(scanned).toContain('test/fixtures/booking/packages/modules/booking/adapters/drizzle-booking-repository.ts');
    expect(scanned).not.toContain('test/fixtures/booking/packages/modules/booking/test/d1-table.ts');
  });

  it('finds no transaction, sql.raw, forbidden sql helper, $client or direct D1 binding call', () => {
    expect(persistenceViolations(tree)).toEqual([]);
  });

  it('uses db.batch for the multi-statement writes of the fixture adapter', () => {
    const adapter = tree['test/fixtures/booking/packages/modules/booking/adapters/drizzle-booking-repository.ts'] ?? '';
    // reschedule and remove (writes), summarize (the aggregations read in one round trip, E29-01).
    expect(adapter.match(/\bdb\.batch\(/g)?.length).toBe(3);
  });

  it.each([
    ['packages/modules/x/adapters/repo.ts', 'await db.transaction(async (tx) => {});', 'transaction'],
    ['packages/modules/x/adapters/repo.ts', 'const q = sql.raw(input);', 'sql.raw'],
    ['packages/modules/x/adapters/repo.ts', 'const q = sql`x ${sql.identifier(name)}`;', 'sql helper'],
    ['packages/modules/x/adapters/repo.ts', 'const q = sub.getSQL();', 'sql helper'],
    ['packages/modules/x/adapters/repo.ts', 'await db.run(sql`DELETE FROM t`);', 'db.run/all/get/values'],
    ['packages/modules/x/adapters/repo.ts', 'const raw = db.$client;', '$client'],
    ['packages/modules/x/adapters/repo.ts', 'await env.DB.prepare("DELETE FROM t").run();', 'D1 binding call'],
    ['packages/modules/x/adapters/repo.ts', 'await database.batch([s]);', 'batch on something other than the Drizzle db'],
    ['packages/modules/x/adapters/repo.ts', 'import { DatabaseSync } from "node:sqlite";', 'driver import'],
    ['packages/modules/x/application/use.ts', 'const q = sql`lower(${col})`;', 'sql tag outside a persistence adapter or schema'],
    ['packages/modules/x/adapters/router.ts', 'const q = sql`lower(${col})`;', 'sql tag outside a persistence adapter or schema'],
    ['packages/modules/x/adapters/repo.ts', 'export function f(d: D1Database) {}', 'D1 binding type'],
    ['test/fixtures/booking/packages/modules/booking/adapters/repo.ts', 'import { drizzle } from "drizzle-orm/d1";', 'drizzle-orm/d1 import'],
  ])('negative: %s with `%s` is reported as %s', (file, line, rule) => {
    expect(persistenceViolations({ [file]: line })).toEqual([`${file}: ${rule}`]);
  });

  it('negative: a D1 connection helper outside the composition root (E09-02 createD1Connection) is reported', () => {
    const helper = 'import type { D1Database } from "@cloudflare/workers-types";\nimport { drizzle } from "drizzle-orm/d1";\nexport function createD1Connection(database: D1Database) {\n  return drizzle(database);\n}\n';
    const file = 'packages/platform/db/d1-connection.ts';
    expect(persistenceViolations({ [file]: helper })).toEqual([`${file}: D1 binding type`, `${file}: drizzle-orm/d1 import`]);
    expect(files.filter((f) => /(^|\/)d1-connection\.ts$/.test(f))).toEqual([]);
  });

  it('negative: test code and comments are not persistence sources', () => {
    expect(persistenceViolations({ 'test/fixtures/booking/packages/modules/booking/test/t.ts': 'env.DB.prepare("x")' })).toEqual([]);
    expect(persistenceViolations({ 'packages/platform/db/x.ts': '// db.transaction is not used' })).toEqual([]);
    expect(persistenceViolations({ 'packages/modules/x/domain/x.ts': 'const m = PATTERN.exec(value);' })).toEqual([]);
  });
});

describe('AT03: the starter itself has no example business table or seed data', () => {
  it('finds none outside test/', () => {
    expect(businessTablesAndSeeds(tree)).toEqual([]);
    expect(files.filter((f) => isStarterBody(f) && /(^|\/)seeds?\//.test(f))).toEqual([]);
    expect(files.filter((f) => isStarterBody(f) && /(^|\/)migrations\//.test(f)).sort()).toEqual([
      'migrations/20261210171550_init/migration.sql',
      'migrations/20261210171550_init/snapshot.json',
    ]);
  });

  it('keeps the example CRUD (tables, rows) in the fixture', () => {
    expect(tree['test/fixtures/booking/packages/modules/booking/adapters/schema.ts']).toMatch(/sqliteTable\("bookings"/);
  });

  it.each([
    ['packages/modules/shop/adapters/schema.ts', 'export const items = sqliteTable("items", {});', 'table declaration'],
    ['migrations/0001_init/migration.sql', 'CREATE TABLE t (id text);', "migration with a table or rows (the starter's only migration is the empty initial one)"],
    ['migrations/20261210171550_init/migration.sql', '-- init\nCREATE TABLE t (id text);', 'SQL file'],
    ['migrations/20261210171550_init/migration.sql', '-- init\nINSERT INTO t VALUES (1);', 'SQL data or DDL'],
    ['migrations/20261210171550_init/snapshot.json', '{"ddl":[{"entityType":"tables","name":"t"}]}', "migration with a table or rows (the starter's only migration is the empty initial one)"],
    ['migrations/20261210171551_seed/migration.sql', '-- nothing', "migration with a table or rows (the starter's only migration is the empty initial one)"],
    ['packages/platform/db/seed.ts', 'export const x = 1;', 'seed or fixture file'],
    ['apps/api/src/init.ts', 'await db.insert(items).values({ id: "1" });', 'insert'],
    ['packages/modules/x/contracts.ts', 'export const bookingInput = 1;', 'example business name'],
    ['packages/modules/x/contracts.ts', 'export const Customers = 1;', 'example business name'],
  ])('negative: %s with `%s` is reported (%s)', (file, text, rule) => {
    expect(businessTablesAndSeeds({ [file]: text }).some((x) => x === `${file}: ${rule}`)).toBe(true);
  });
});
