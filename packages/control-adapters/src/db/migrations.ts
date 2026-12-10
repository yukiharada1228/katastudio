// Reading and verifying the versioned migrations of the Studio management DB (E26-01, ADR-016, design §9.1).
//
// Layout (drizzle-kit 1.0.0-rc.6): migrations/<YYYYMMDDhhmmss>_<name>/{migration.sql,snapshot.json} and
// migrations/manifest.json, which records each migration's name, order and SHA-256 (of migration.sql and
// snapshot.json) and the generator version. The manifest is reviewed with the SQL; `verifyMigrations` fails when a
// committed migration is changed, removed, reordered or added without updating the manifest, when two migrations
// share a time prefix (ADR-016 condition 1), or when a migration contains a statement that must not be applied
// automatically (ADR-016 condition 3).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'migrations');
export const MANIFEST_FILE = 'manifest.json';
export const MANIFEST_FORMAT = 1;
/** drizzle-kit version the migrations are generated with (ADR-016: 1.0.0-rc.6, pinned exactly). */
export const GENERATOR = 'drizzle-kit@1.0.0-rc.6';
const NAME_PATTERN = /^(\d{14})_[a-z0-9_]{1,64}$/;

export interface MigrationFile {
  readonly name: string;
  readonly sql: string;
  readonly sha256: string;
  readonly snapshotSha256: string;
}

export interface ManifestEntry {
  readonly name: string;
  readonly sha256: string;
  readonly snapshotSha256: string;
}

export interface Manifest {
  readonly format: number;
  readonly generator: string;
  readonly migrations: readonly ManifestEntry[];
}

export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

/** The migration folders in apply order (by name, i.e. by time prefix). Anything else in the folder is a problem. */
export function readMigrations(dir: string = MIGRATIONS_DIR): { files: MigrationFile[]; problems: string[] } {
  const files: MigrationFile[] = [];
  const problems: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    if (e.name === MANIFEST_FILE && e.isFile()) continue;
    if (!e.isDirectory() || !NAME_PATTERN.test(e.name)) {
      problems.push(`${e.name}: unexpected entry in the migrations folder (expected <YYYYMMDDhhmmss>_<name>/ folders and ${MANIFEST_FILE})`);
      continue;
    }
    const sqlPath = join(dir, e.name, 'migration.sql');
    const snapshotPath = join(dir, e.name, 'snapshot.json');
    if (!existsSync(sqlPath) || !existsSync(snapshotPath)) {
      problems.push(`${e.name}: migration.sql and snapshot.json are both required`);
      continue;
    }
    const sqlBytes = readFileSync(sqlPath);
    files.push({ name: e.name, sql: sqlBytes.toString('utf8'), sha256: sha256(sqlBytes), snapshotSha256: sha256(readFileSync(snapshotPath)) });
  }
  return { files, problems };
}

export function buildManifest(files: readonly MigrationFile[]): Manifest {
  return { format: MANIFEST_FORMAT, generator: GENERATOR, migrations: files.map(({ name, sha256: h, snapshotSha256 }) => ({ name, sha256: h, snapshotSha256 })) };
}

export function serializeManifest(manifest: Manifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function readManifest(dir: string = MIGRATIONS_DIR): Manifest | undefined {
  const path = join(dir, MANIFEST_FILE);
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, 'utf8')) as Manifest;
}

/**
 * Statements that are never applied automatically (ADR-016 condition 3, E26-04): a table rebuild or DROP TABLE
 * can delete or change child rows through ON DELETE actions without an error, and REPLACE / DELETE remove rows.
 * Until the SQL-aware checker of E27-01 exists, any occurrence refuses the migration (false positives are safe:
 * the change is then written as a reviewed custom migration and applied by hand to a copy first, procedure R2).
 */
export const FORBIDDEN_STATEMENTS: readonly { readonly pattern: RegExp; readonly reason: string }[] = [
  { pattern: /\bDROP\s+TABLE\b/i, reason: 'DROP TABLE' },
  { pattern: /__new_/i, reason: 'table rebuild (__new_ table)' },
  { pattern: /\bPRAGMA\s+(?:main\.)?foreign_keys\b/i, reason: 'PRAGMA foreign_keys' },
  { pattern: /\bREPLACE\b/i, reason: 'REPLACE' },
  // Any DELETE other than the `ON DELETE <action>` clause of a foreign key definition.
  { pattern: /\bDELETE\b/i, reason: 'DELETE' },
  { pattern: /\bALTER\s+TABLE\b[\s\S]*?\bRENAME\s+TO\b/i, reason: 'table rename' },
  // A statement that ends or nests the migrator's transaction (BEGIN, END, COMMIT, ROLLBACK, SAVEPOINT, RELEASE)
  // would commit part of a migration without its history row. Matched at the start of a statement, so the
  // `RAISE(ROLLBACK, ...)` / `ON CONFLICT ROLLBACK` clauses are not matched; a trigger body's `END` is (no
  // migration has a trigger). The migrator also denies these statements at run time (./migrator.ts).
  { pattern: /(?:^|;)\s*(?:BEGIN|END|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i, reason: 'transaction control statement' },
];

/**
 * The reasons a migration is refused. Matched on the text as written and on the text with comments blanked out
 * and FK `ON DELETE` clauses removed, so that comments cannot hide a keyword (`DROP/**\/TABLE`). Matching is
 * deliberately coarse: a keyword inside a string literal or comment also refuses the migration.
 */
export function forbiddenStatements(sqlText: string): string[] {
  const blanked = sqlText.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
  const variants = [sqlText, blanked].map((s) => s.replace(/\bON\s+DELETE\s+(?:RESTRICT|CASCADE|SET\s+NULL|SET\s+DEFAULT|NO\s+ACTION)\b/gi, ' '));
  return FORBIDDEN_STATEMENTS.filter((f) => variants.some((v) => f.pattern.test(v))).map((f) => f.reason);
}

/** Problems that make the migration set unusable. Empty means the migrator may apply them. */
export function verifyMigrations(files: readonly MigrationFile[], manifest: Manifest | undefined): string[] {
  const problems: string[] = [];
  const prefixes = new Map<string, string>();
  for (const f of files) {
    const prefix = f.name.slice(0, 14);
    const other = prefixes.get(prefix);
    if (other) problems.push(`${f.name}: same time prefix as ${other} (the apply order would depend on the names; ADR-016 condition 1)`);
    prefixes.set(prefix, f.name);
    const forbidden = forbiddenStatements(f.sql);
    if (forbidden.length) problems.push(`${f.name}: contains ${forbidden.join(', ')}, which is never applied automatically (ADR-016 condition 3)`);
  }
  if (!manifest) {
    problems.push(`${MANIFEST_FILE} is missing (run npm run db:manifest)`);
    return problems;
  }
  if (manifest.format !== MANIFEST_FORMAT) problems.push(`${MANIFEST_FILE}: format ${String(manifest.format)} is not ${MANIFEST_FORMAT}`);
  if (manifest.generator !== GENERATOR) problems.push(`${MANIFEST_FILE}: generator ${manifest.generator} is not ${GENERATOR}`);
  const n = Math.max(files.length, manifest.migrations.length);
  for (let i = 0; i < n; i++) {
    const f = files[i];
    const m = manifest.migrations[i];
    if (!m) problems.push(`${f?.name ?? '?'}: not in ${MANIFEST_FILE} (run npm run db:manifest and review)`);
    else if (!f) problems.push(`${m.name}: in ${MANIFEST_FILE} but missing from the migrations folder (a committed migration must not be removed)`);
    else if (f.name !== m.name) problems.push(`position ${i}: ${MANIFEST_FILE} has ${m.name}, the folder has ${f.name} (committed migrations must not be reordered)`);
    else {
      if (f.sha256 !== m.sha256) problems.push(`${f.name}: migration.sql differs from ${MANIFEST_FILE} (a committed migration must not be changed; add a new one)`);
      if (f.snapshotSha256 !== m.snapshotSha256) problems.push(`${f.name}: snapshot.json differs from ${MANIFEST_FILE}`);
    }
  }
  return problems;
}
