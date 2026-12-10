// kata doctor (E32-07, design §22.2, ADR-023, ADR-025, ADR-016): a read-only diagnosis of the project's runtime, lock,
// configuration, local database and secrets. It reads files only: it never writes to the project or its database,
// never talks to the network and never starts a program (no npm, no Wrangler, no drizzle-kit, no Python). The one
// write of a run is the frame's operation log record (`.studio/logs/`, ADR-030), as for every command.
//
// Checks, in this fixed order (each is ok, warning, error, unknown or not-applicable):
// - runtime-node: this Node.js version against package.json `engines.node` (`>=A <B` style comparators only).
// - runtime-typescript: the TypeScript 7 compiler path the scripts use (node_modules/@typescript/native/bin/tsc) and
//   its installed version against the pinned devDependency. Not installed is a warning (run npm ci).
// - runtime-wrangler: the installed Wrangler against the pinned devDependency.
// - runtime-python: not-applicable without pyproject.toml; with one, unknown (this version starts no program).
// - config-package-json, config-wrangler, config-drizzle: present, regular files, parseable and of the expected shape.
// - lock-modules: .studio/modules.lock.json (ADR-023) and whether the bundled registry knows every locked module.
// - lock-core: .studio/core.json (kata init) and its template version against the lock's coreVersion.
// - lock-package: package-lock.json in step with package.json, and every module's pinned npm dependency in package.json.
// - database-local: the db:status semantics of the starter (E26-02): which migrations the local D1 database has
//   applied. A database that cannot be read is `unknown`, never "nothing to apply". The database is read from a
//   private copy in the OS temp directory (main file and -wal), because Wrangler's local D1 is always in WAL mode
//   (docs/spikes/E26-05.md §3) and opening the original would touch its -shm.
// - secrets: the names of the secrets the installed modules declare (manifest requiredSecrets, ADR-025) and whether
//   each is set in the local secrets file Wrangler reads (.dev.vars, or else .env and .env.local; Cloudflare docs
//   "Secrets", developers.cloudflare.com/workers/configuration/secrets/, retrieved 2026-12-10). Only names and
//   set/unset are reported; a value is never kept, compared to anything else or printed.
//
// Status: any error -> incompatible (exit 2); otherwise ok (exit 0) with warnings as diagnostics. Outside a project
// -> invalid-input (2). A damaged kata installation (bundled registry) -> internal-error (1, from the frame).
// Messages are fixed text plus versions, counts and the contract's names; never file content (a JSON parse error
// message would quote the file, so it is not used).
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { KebabIdSchema, NpmNameSchema, SecretNameSchema, SEMVER_PATTERN, SemverSchema, SingleLineTextSchema } from '../contracts/common.ts';
import { CORE_RECORD_PATH, CoreRecordSchema } from '../contracts/core.ts';
import { LOCK_PATH, type ModuleLock } from '../contracts/lock.ts';
import type { Diagnostic } from '../contracts/output.ts';
import { defineCommand, type CommandContext } from '../cli/command.ts';
import { locate, lstatOrNull, readLocated } from '../cli/fs-safe.ts';
import { readLock } from '../cli/project.ts';
import type { VerifiedRegistry } from '../registry/verify.ts';

export const CHECK_STATUSES = ['ok', 'warning', 'error', 'unknown', 'not-applicable'] as const;
type CheckStatus = (typeof CHECK_STATUSES)[number];

export const TSC_PATH = 'node_modules/@typescript/native/bin/tsc';
const TS_PACKAGE = '@typescript/native';
const MAX_CONFIG_BYTES = 1024 * 1024;
const MAX_PACKAGE_LOCK_BYTES = 32 * 1024 * 1024;
const MAX_DATABASE_BYTES = 1024 * 1024 * 1024;
const MAX_LISTED = 100;
/** SemverSchema's length limit: a longer version read from the project is treated as unreadable. */
const SEMVER_MAX = 64;
/** Migration folder names as drizzle-kit writes them (starter scripts/db/lib/migrations.ts MIGRATION_NAME). */
const MIGRATION_ID = /^\d{14}_[a-z0-9_]{1,96}$/;
const D1_BINDING = 'DB';
const D1_OBJECT_DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';

// --- data contract ---

const Base = { status: z.enum(CHECK_STATUSES), message: SingleLineTextSchema };
const FileState = z.enum(['valid', 'missing', 'not-a-regular-file', 'too-large', 'syntax-error', 'invalid']);
const MigrationIdSchema = z.string().regex(MIGRATION_ID);

const RequiredSecretRow = z.strictObject({
  module: KebabIdSchema,
  name: SecretNameSchema,
  required: z.boolean(),
  state: z.enum(['set', 'unset', 'unknown']),
});

export const DoctorCheckSchema = z.discriminatedUnion('id', [
  z.strictObject({
    id: z.literal('runtime-node'),
    ...Base,
    required: z.string().max(140).nullable().meta({ description: 'package.json engines.node; null when absent' }),
    actual: SemverSchema,
  }),
  z.strictObject({ id: z.literal('runtime-typescript'), ...Base, path: z.literal(TSC_PATH), required: SemverSchema.nullable(), installed: SemverSchema.nullable() }),
  z.strictObject({ id: z.literal('runtime-wrangler'), ...Base, required: SemverSchema.nullable(), installed: SemverSchema.nullable() }),
  z.strictObject({ id: z.literal('runtime-python'), ...Base, pyproject: z.boolean() }),
  z.strictObject({ id: z.literal('config-package-json'), ...Base, state: FileState }),
  z.strictObject({ id: z.literal('config-wrangler'), ...Base, state: FileState }),
  z.strictObject({ id: z.literal('config-drizzle'), ...Base, state: FileState }),
  z.strictObject({
    id: z.literal('lock-modules'),
    ...Base,
    state: z.enum(['absent', 'present', 'invalid']),
    moduleCount: z.int().min(0),
    unrecognizedModuleNames: z.array(KebabIdSchema),
  }),
  z.strictObject({
    id: z.literal('lock-core'),
    ...Base,
    state: z.enum(['absent', 'present', 'invalid']),
    templateVersion: SemverSchema.nullable(),
    lockCoreVersion: SemverSchema.nullable(),
  }),
  z.strictObject({
    id: z.literal('lock-package'),
    ...Base,
    state: FileState,
    mismatchedDependencyNames: z.array(NpmNameSchema).max(MAX_LISTED),
    mismatchedCount: z.int().min(0),
  }),
  z.strictObject({
    id: z.literal('database-local'),
    ...Base,
    database: z.enum(['uninitialized', 'initialized', 'unknown']),
    migrationsTotal: z.int().min(0),
    applied: z.int().min(0).nullable().meta({ description: 'null when the database is unknown' }),
    pending: z.array(MigrationIdSchema).max(MAX_LISTED).nullable().meta({ description: 'null when the database is unknown (never "nothing to apply")' }),
    appliedButMissing: z.int().min(0).nullable(),
  }),
  z.strictObject({
    id: z.literal('secrets'),
    ...Base,
    source: z.enum(['.dev.vars', '.env', 'none']).meta({ description: 'the local secrets file Wrangler would read; only names are read from it' }),
    requiredSecrets: z.array(RequiredSecretRow),
  }),
]);
export type DoctorCheck = z.infer<typeof DoctorCheckSchema>;

export const DoctorDataSchema = z.strictObject({
  summary: z.strictObject({ ok: z.int().min(0), warning: z.int().min(0), error: z.int().min(0), unknown: z.int().min(0), notApplicable: z.int().min(0) }),
  checks: z.array(DoctorCheckSchema),
});
export type DoctorData = z.infer<typeof DoctorDataSchema>;

// --- version ranges (package.json engines) ---

type Triple = [number, number, number];

function parseTriple(s: string, partial: boolean): Triple | null {
  const m = (partial ? /^v?(\d+)(?:\.(\d+)(?:\.(\d+))?)?$/ : /^v?(\d+)\.(\d+)\.(\d+)$/).exec(s);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

const cmp = (a: Triple, b: Triple): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * Whether `version` (X.Y.Z) satisfies a range of space-separated comparators (`>=`, `>`, `<=`, `<`, `=`, partial
 * versions padded with 0, e.g. `>=26.0.0 <27`). null for anything else (`||`, `^`, `~`, `x`, a bare partial version):
 * kata does not guess what such a range means.
 */
export function satisfiesRange(version: string, range: string): boolean | null {
  const v = parseTriple(version, false);
  const parts = range.trim().split(/\s+/);
  if (v === null || range.trim() === '' || parts.length > 4) return null;
  for (const part of parts) {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(part);
    if (!m) return null;
    const op = m[1] ?? '=';
    const bound = parseTriple(m[2]!, op !== '=');
    if (bound === null) return null;
    const c = cmp(v, bound);
    const ok = op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '<' ? c < 0 : c === 0;
    if (!ok) return false;
  }
  return true;
}

// --- reading ---

type JsonRead = { state: 'valid'; json: unknown } | { state: Exclude<z.infer<typeof FileState>, 'valid' | 'invalid'> };

function readText(root: string, rel: string, maxBytes: number): { state: 'valid'; text: string } | { state: 'missing' | 'not-a-regular-file' | 'too-large' | 'syntax-error' } {
  const entry = locate(root, rel);
  if (entry.kind === 'missing') return { state: 'missing' };
  if (entry.kind !== 'file') return { state: 'not-a-regular-file' };
  const bytes = readLocated(entry, maxBytes);
  if (bytes === 'too-large') return { state: 'too-large' };
  try {
    return { state: 'valid', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { state: 'syntax-error' };
  }
}

/** JSON with comments and trailing commas removed (strings kept), as wrangler.jsonc allows. */
export function stripJsonc(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j;
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function readJson(root: string, rel: string, maxBytes: number, jsonc = false): JsonRead {
  const t = readText(root, rel, maxBytes);
  if (t.state !== 'valid') return t;
  try {
    // The parse error's message quotes the file, so it is dropped.
    return { state: 'valid', json: JSON.parse(jsonc ? stripJsonc(t.text) : t.text) };
  } catch {
    return { state: 'syntax-error' };
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

const FILE_STATE_TEXT: Record<Exclude<z.infer<typeof FileState>, 'valid'>, string> = {
  missing: 'is missing',
  'not-a-regular-file': 'is not a regular file (symlinks are not followed)',
  'too-large': 'is too large to read',
  'syntax-error': 'cannot be parsed (syntax error or not UTF-8)',
  invalid: 'does not have the expected shape',
};

/** The installed version of a package under node_modules, or null (not installed / unreadable). */
function installedVersion(root: string, pkg: string): string | null {
  const r = readJson(root, `node_modules/${pkg}/package.json`, MAX_CONFIG_BYTES);
  if (r.state !== 'valid' || !isObject(r.json)) return null;
  return semverOrNull(r.json.version);
}

/** A version that fits SemverSchema (the pattern and its 64-character limit), or null. */
function semverOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length <= SEMVER_MAX && SEMVER_PATTERN.test(v) ? v : null;
}

/** The exact version a devDependency pins: `1.2.3` or the alias form `npm:<name>@1.2.3`. */
function pinnedVersion(pkg: Record<string, unknown> | null, name: string): string | null {
  if (pkg === null) return null;
  for (const k of ['devDependencies', 'dependencies']) {
    const deps = pkg[k];
    if (!isObject(deps) || typeof deps[name] !== 'string') continue;
    const spec = deps[name];
    const m = /^(?:npm:(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+@)?(.+)$/.exec(spec);
    return m ? semverOrNull(m[1]) : null;
  }
  return null;
}

// --- checks ---

function checkNode(pkg: Record<string, unknown> | null, actual: string): DoctorCheck {
  const engines = pkg?.engines;
  // Only spaces separate comparators (no tab or newline). The range is reported in `required` only, never in the
  // message, so a 140-character range cannot push the message past SingleLineTextSchema's 200 characters.
  const required = isObject(engines) && typeof engines.node === 'string' && engines.node.length <= 140 && /^[0-9A-Za-z.<>=^~|*x -]*$/.test(engines.node) ? engines.node : null;
  if (required === null) return { id: 'runtime-node', status: 'warning', message: 'package.json declares no usable engines.node; the Node.js version was not checked', required: null, actual };
  const ok = satisfiesRange(actual, required);
  if (ok === null) return { id: 'runtime-node', status: 'unknown', message: 'package.json engines.node uses a range form kata does not evaluate (use >=A <B)', required, actual };
  return ok
    ? { id: 'runtime-node', status: 'ok', message: `Node.js ${actual} satisfies package.json engines.node`, required, actual }
    : { id: 'runtime-node', status: 'error', message: `Node.js ${actual} does not satisfy package.json engines.node; install a Node.js that does`, required, actual };
}

function checkTool(root: string, pkg: Record<string, unknown> | null, id: 'runtime-typescript' | 'runtime-wrangler'): DoctorCheck {
  const name = id === 'runtime-typescript' ? TS_PACKAGE : 'wrangler';
  // The compiler path is in the `path` field; keeping it out of the message leaves room for two 64-character versions.
  const label = id === 'runtime-typescript' ? 'TypeScript' : 'Wrangler';
  const required = pinnedVersion(pkg, name);
  let installed = installedVersion(root, name);
  const extra = id === 'runtime-typescript' ? { path: TSC_PATH } : {};
  // The compiler the scripts call must itself be a regular file (not followed if it is a symlink).
  if (id === 'runtime-typescript' && installed !== null && locate(root, TSC_PATH).kind !== 'file') installed = null;
  const row = (status: CheckStatus, message: string) => ({ id, status, message, ...extra, required, installed }) as DoctorCheck;
  if (required === null) return row('warning', `package.json does not pin ${name} to an exact version`);
  if (installed === null) return row('warning', `${label} is not installed; run npm ci`);
  if (id === 'runtime-typescript' && !installed.startsWith('7.')) return row('error', `${label} is ${installed}, not TypeScript 7`);
  if (installed !== required) return row('error', `${label} ${installed} is installed but package.json pins ${required}; run npm ci`);
  return row('ok', `${label} ${installed}`);
}

function checkPython(root: string): DoctorCheck {
  const present = lstatOrNull(join(root, 'pyproject.toml')) !== null;
  return present
    ? { id: 'runtime-python', status: 'unknown', message: 'pyproject.toml is present; this version of kata doctor does not run Python or uv to check them', pyproject: true }
    : { id: 'runtime-python', status: 'not-applicable', message: 'no pyproject.toml: the project has no Python part', pyproject: false };
}

function fileCheck(id: 'config-package-json' | 'config-wrangler' | 'config-drizzle', rel: string, state: z.infer<typeof FileState>, okMessage: string, invalidMessage: string): DoctorCheck {
  if (state === 'valid') return { id, status: 'ok', message: okMessage, state };
  return { id, status: 'error', message: state === 'invalid' ? invalidMessage : `${rel} ${FILE_STATE_TEXT[state]}`, state };
}

interface WranglerD1 {
  /** The name Miniflare derives the local database file from, or why it cannot be located. */
  objectName: string | null;
  problem: string | null;
}

/** The DB entry of wrangler.jsonc, with the starter's db:status rules (scripts/db/lib/local-d1.ts). */
function wranglerD1(config: unknown): WranglerD1 {
  const list = isObject(config) ? config.d1_databases : undefined;
  const entry = Array.isArray(list) ? (list as unknown[]).find((d) => isObject(d) && d.binding === D1_BINDING) : undefined;
  if (!isObject(entry)) return { objectName: null, problem: `wrangler.jsonc has no d1_databases entry with binding ${D1_BINDING}` };
  if (entry.migrations_dir !== 'migrations' || entry.migrations_pattern !== 'migrations/*/migration.sql')
    return { objectName: null, problem: 'the DB entry of wrangler.jsonc must have migrations_dir "migrations" and migrations_pattern "migrations/*/migration.sql"' };
  if ('preview_database_id' in entry) return { objectName: null, problem: 'the DB entry of wrangler.jsonc has preview_database_id; the local database file cannot be located' };
  return { objectName: typeof entry.database_id === 'string' ? entry.database_id : D1_BINDING, problem: null };
}

/** Miniflare's `idFromName` for the D1 Durable Object namespace (the same as the starter's local-d1.ts). */
export function miniflareObjectId(name: string): string {
  const key = createHash('sha256').update('miniflare-D1DatabaseObject').digest();
  const head = createHmac('sha256', key).update(name).digest().subarray(0, 16);
  const tail = createHmac('sha256', key).update(head).digest().subarray(0, 16);
  return Buffer.concat([head, tail]).toString('hex');
}

function migrationIds(root: string): string[] | null {
  // lstat: a symlinked migrations folder is not followed.
  const st = lstatOrNull(join(root, 'migrations'));
  if (st === null) return [];
  if (!st.isDirectory()) return null;
  try {
    return readdirSync(join(root, 'migrations'))
      .filter((n) => lstatOrNull(join(root, 'migrations', n))?.isDirectory() === true)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return null;
  }
}

/** Applied migration names (d1_migrations) read from a private copy of the database, or null when unreadable. */
function readAppliedMigrations(databaseFile: string): string[] | null {
  const wal = lstatOrNull(`${databaseFile}-wal`);
  if (wal !== null && !wal.isFile()) return null;
  const dir = mkdtempSync(join(tmpdir(), 'kata-doctor-'));
  let db: DatabaseSync | undefined;
  try {
    const copy = join(dir, 'db.sqlite');
    copyFileSync(databaseFile, copy);
    if (wal !== null) copyFileSync(`${databaseFile}-wal`, `${copy}-wal`);
    db = new DatabaseSync(copy);
    const has = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'd1_migrations'").get();
    if (has === undefined) return [];
    return (db.prepare('SELECT name FROM d1_migrations ORDER BY id').all() as { name: unknown }[]).map((r) => String(r.name));
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

function checkDatabase(root: string, wrangler: WranglerD1 | null): DoctorCheck {
  const ids = migrationIds(root);
  const unknown = (message: string): DoctorCheck => ({ id: 'database-local', status: 'unknown', message: `local D1 database unknown, applied migrations not known: ${message}`, database: 'unknown', migrationsTotal: ids?.length ?? 0, applied: null, pending: null, appliedButMissing: null });
  if (ids === null) return unknown('migrations is not a directory');
  if (wrangler === null) return unknown('wrangler.jsonc could not be read');
  if (wrangler.problem !== null) return unknown(wrangler.problem);
  const rel = `${D1_OBJECT_DIR}/${miniflareObjectId(wrangler.objectName!)}.sqlite`;
  const entry = locate(root, rel);
  let appliedNames: string[];
  let database: 'uninitialized' | 'initialized';
  if (entry.kind === 'missing') {
    let others: string[] = [];
    const dirStat = lstatOrNull(join(root, ...D1_OBJECT_DIR.split('/')));
    if (dirStat?.isDirectory() === true) {
      try {
        others = readdirSync(join(root, ...D1_OBJECT_DIR.split('/'))).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
      } catch {
        return unknown('the local state folder cannot be listed');
      }
    }
    if (others.length > 0) return unknown(`the state folder has ${others.length} other local D1 database(s) but not the one Wrangler 4.167.0 uses for binding ${D1_BINDING}`);
    appliedNames = [];
    database = 'uninitialized';
  } else if (entry.kind !== 'file') {
    return unknown('the database file is not a regular file (symlinks are not followed)');
  } else if (entry.size > MAX_DATABASE_BYTES) {
    return unknown('the database file is larger than kata doctor reads');
  } else {
    const read = readAppliedMigrations(entry.absolute);
    if (read === null) return unknown('the database file cannot be read');
    appliedNames = read;
    database = 'initialized';
  }
  const appliedIds = new Set(appliedNames.map((n) => n.replace(/\/migration\.sql$/, '')));
  const pending = ids.filter((id) => !appliedIds.has(id));
  const appliedButMissing = [...appliedIds].filter((id) => !ids.includes(id)).length;
  const listed = pending.filter((id) => MIGRATION_ID.test(id)).slice(0, MAX_LISTED);
  const applied = ids.length - pending.length;
  const row = (status: CheckStatus, message: string): DoctorCheck => ({ id: 'database-local', status, message, database, migrationsTotal: ids.length, applied, pending: listed, appliedButMissing });
  if (database === 'uninitialized') return row('warning', `local D1 database: not created yet; ${pending.length} migration(s) to apply (npm run db:migrate:local)`);
  if (pending.length > 0 || appliedButMissing > 0)
    return row(
      'warning',
      `local D1 database: ${applied} of ${ids.length} migration(s) applied, ${pending.length} pending${appliedButMissing > 0 ? `, ${appliedButMissing} applied but not in migrations/` : ''} (npm run db:status for details)`,
    );
  return row('ok', `local D1 database: all ${ids.length} migration(s) applied`);
}

function checkLockModules(lock: ReturnType<typeof readLock>, registry: VerifiedRegistry): DoctorCheck {
  if (lock.kind === 'absent') return { id: 'lock-modules', status: 'warning', message: `${LOCK_PATH} is missing (kata init writes it)`, state: 'absent', moduleCount: 0, unrecognizedModuleNames: [] };
  if (lock.kind === 'invalid') return { id: 'lock-modules', status: 'error', message: `${LOCK_PATH} cannot be read or does not match the lock schema (see the lock/ diagnostics)`, state: 'invalid', moduleCount: 0, unrecognizedModuleNames: [] };
  const known = new Set(registry.modules.map((m) => `${m.name}@${m.version}@${m.manifestSha256}`));
  const unrecognized = lock.lock.modules.filter((m) => !known.has(`${m.name}@${m.version}@${m.manifestSha256}`)).map((m) => m.name);
  const n = lock.lock.modules.length;
  return unrecognized.length === 0
    ? { id: 'lock-modules', status: 'ok', message: `${LOCK_PATH}: core ${lock.lock.coreVersion} and ${n} module(s), all in the bundled registry`, state: 'present', moduleCount: n, unrecognizedModuleNames: [] }
    : { id: 'lock-modules', status: 'error', message: `${unrecognized.length} locked module(s) are not in the registry bundled with this kata CLI (kata list shows which)`, state: 'present', moduleCount: n, unrecognizedModuleNames: unrecognized };
}

function checkLockCore(root: string, lock: ModuleLock | null): DoctorCheck {
  const lockCoreVersion = lock?.coreVersion ?? null;
  const r = readJson(root, CORE_RECORD_PATH, MAX_CONFIG_BYTES);
  if (r.state === 'missing') return { id: 'lock-core', status: 'warning', message: `${CORE_RECORD_PATH} is missing; the core template version is not recorded`, state: 'absent', templateVersion: null, lockCoreVersion };
  const parsed = r.state === 'valid' ? CoreRecordSchema.safeParse(r.json) : null;
  if (parsed === null || !parsed.success) return { id: 'lock-core', status: 'error', message: `${CORE_RECORD_PATH} cannot be read or does not match its schema`, state: 'invalid', templateVersion: null, lockCoreVersion };
  const templateVersion = parsed.data.template.version;
  if (lockCoreVersion !== null && lockCoreVersion !== templateVersion)
    return { id: 'lock-core', status: 'error', message: `core template ${templateVersion} differs from the lock's coreVersion ${lockCoreVersion}`, state: 'present', templateVersion, lockCoreVersion };
  return { id: 'lock-core', status: 'ok', message: `core template ${templateVersion}${lockCoreVersion === null ? '' : `, the same as the lock's coreVersion`}`, state: 'present', templateVersion, lockCoreVersion };
}

function checkLockPackage(root: string, pkg: Record<string, unknown> | null, lock: ModuleLock | null): DoctorCheck {
  const row = (status: CheckStatus, message: string, state: z.infer<typeof FileState>, names: string[] = []): DoctorCheck => ({
    id: 'lock-package',
    status,
    message,
    state,
    mismatchedDependencyNames: names.filter((n) => NpmNameSchema.safeParse(n).success).slice(0, MAX_LISTED),
    mismatchedCount: names.length,
  });
  if (pkg === null) return row('unknown', 'package.json cannot be read, so package-lock.json was not compared', 'valid');
  const r = readJson(root, 'package-lock.json', MAX_PACKAGE_LOCK_BYTES);
  if (r.state !== 'valid') return row('error', `package-lock.json ${FILE_STATE_TEXT[r.state]}`, r.state);
  const rootEntry = isObject(r.json) && isObject(r.json.packages) ? r.json.packages[''] : undefined;
  if (!isObject(rootEntry)) return row('error', 'package-lock.json has no root package entry (lockfileVersion 3)', 'invalid');
  const mismatched = new Set<string>();
  for (const k of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const a = isObject(pkg[k]) ? pkg[k] : {};
    const b = isObject(rootEntry[k]) ? rootEntry[k] : {};
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[name] !== b[name]) mismatched.add(name);
  }
  // Every npm dependency a module declares is pinned exactly in package.json (ADR-031; the engine writes it there).
  const declared: Record<string, unknown> = { ...(isObject(pkg.devDependencies) ? pkg.devDependencies : {}), ...(isObject(pkg.dependencies) ? pkg.dependencies : {}) };
  for (const m of lock?.modules ?? []) for (const [name, version] of Object.entries(m.dependencies.npm)) if (declared[name] !== version) mismatched.add(name);
  const names = [...mismatched].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  return names.length === 0
    ? row('ok', 'package-lock.json is in step with package.json and the locked modules', 'valid')
    : row('error', `${names.length} dependency(ies) differ between package.json, package-lock.json and the locked modules; run npm install or kata add again`, 'valid', names);
}

/** Names that have a non-empty value in a dotenv-style file. The values are not kept. */
function namesSet(text: string): Set<string> {
  const names = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (!m) continue;
    const v = m[2]!.trim();
    if (v !== '' && v !== '""' && v !== "''" && !v.startsWith('#')) names.add(m[1]!);
  }
  return names;
}

function checkSecrets(root: string, lock: ModuleLock | null, registry: VerifiedRegistry): DoctorCheck {
  const devVars = lstatOrNull(join(root, '.dev.vars')) !== null;
  const dotEnvFiles = ['.env', '.env.local'].filter((f) => lstatOrNull(join(root, f)) !== null);
  const source = devVars ? '.dev.vars' : dotEnvFiles.length > 0 ? '.env' : 'none';
  const declared: { module: string; name: string; required: boolean; known: boolean }[] = [];
  for (const m of lock?.modules ?? []) {
    const v = registry.modules.find((r) => r.name === m.name && r.version === m.version && r.manifestSha256 === m.manifestSha256);
    if (v === undefined) continue;
    for (const s of v.manifest.requiredSecrets) declared.push({ module: m.name, name: s.name, required: s.required, known: true });
  }
  const unknownModules = (lock?.modules ?? []).filter((m) => !registry.modules.some((r) => r.name === m.name && r.version === m.version && r.manifestSha256 === m.manifestSha256)).length;
  if (declared.length === 0)
    return unknownModules > 0
      ? { id: 'secrets', status: 'unknown', message: `${unknownModules} locked module(s) are not in the bundled registry, so their secrets are not known`, source, requiredSecrets: [] }
      : { id: 'secrets', status: 'ok', message: 'no installed module declares a secret', source, requiredSecrets: [] };
  // Read names only. Wrangler reads .dev.vars alone when it exists, else every .env file merged.
  let set: Set<string> | null = new Set();
  for (const f of devVars ? ['.dev.vars'] : dotEnvFiles) {
    const t = readText(root, f, MAX_CONFIG_BYTES);
    if (t.state !== 'valid') {
      set = null;
      break;
    }
    for (const n of namesSet(t.text)) set.add(n);
  }
  const rows = declared.map((d) => ({ module: d.module, name: d.name, required: d.required, state: set === null ? ('unknown' as const) : set.has(d.name) ? ('set' as const) : ('unset' as const) }));
  const unsetRequired = rows.filter((r) => r.required && r.state === 'unset');
  if (set === null) return { id: 'secrets', status: 'unknown', message: `the local secrets file (${source}) cannot be read (symlinks are not followed); only its names would be read`, source, requiredSecrets: rows };
  if (unsetRequired.length > 0)
    return { id: 'secrets', status: 'error', message: `${unsetRequired.length} required secret(s) not set in ${source === 'none' ? '.dev.vars' : source} (requiredSecrets names them)`, source, requiredSecrets: rows };
  if (unknownModules > 0) return { id: 'secrets', status: 'unknown', message: `${unknownModules} locked module(s) are not in the bundled registry, so their secrets are not known`, source, requiredSecrets: rows };
  return { id: 'secrets', status: 'ok', message: `every required secret is set in ${source}`, source, requiredSecrets: rows };
}

/** Runs every check. `nodeVersion` is injectable for tests only. */
export function diagnose(context: Pick<CommandContext, 'projectRoot' | 'registry'>, nodeVersion: string = process.versions.node): { checks: DoctorCheck[]; lockDiagnostics: Diagnostic[] } {
  const root = context.projectRoot!;
  const pkgRead = readJson(root, 'package.json', MAX_CONFIG_BYTES);
  const pkg = pkgRead.state === 'valid' && isObject(pkgRead.json) ? pkgRead.json : null;
  const pkgState: z.infer<typeof FileState> = pkgRead.state === 'valid' ? (pkg === null ? 'invalid' : 'valid') : pkgRead.state;

  const wranglerRead = readJson(root, 'wrangler.jsonc', MAX_CONFIG_BYTES, true);
  const wrangler = wranglerRead.state === 'valid' ? wranglerD1(wranglerRead.json) : null;
  const wranglerState: z.infer<typeof FileState> = wranglerRead.state !== 'valid' ? wranglerRead.state : !isObject(wranglerRead.json) || wrangler!.problem !== null ? 'invalid' : 'valid';

  const drizzle = readText(root, 'drizzle.config.ts', MAX_CONFIG_BYTES);
  const drizzleState: z.infer<typeof FileState> = drizzle.state !== 'valid' ? drizzle.state : /defineConfig\s*\(/.test(drizzle.text) && /dialect\s*:\s*["']sqlite["']/.test(drizzle.text) ? 'valid' : 'invalid';

  const lock = readLock(root);
  const lockValue = lock.kind === 'present' ? lock.lock : null;
  const checks: DoctorCheck[] = [
    checkNode(pkg, nodeVersion),
    checkTool(root, pkg, 'runtime-typescript'),
    checkTool(root, pkg, 'runtime-wrangler'),
    checkPython(root),
    fileCheck('config-package-json', 'package.json', pkgState, 'package.json is valid JSON', 'package.json is not a JSON object'),
    fileCheck('config-wrangler', 'wrangler.jsonc', wranglerState, `wrangler.jsonc is valid and has the local D1 binding ${D1_BINDING}`, `wrangler.jsonc: ${wrangler?.problem ?? 'not a JSON object'}`),
    fileCheck('config-drizzle', 'drizzle.config.ts', drizzleState, 'drizzle.config.ts is present (defineConfig, dialect sqlite)', 'drizzle.config.ts does not call defineConfig with dialect "sqlite"'),
    checkLockModules(lock, context.registry),
    checkLockCore(root, lockValue),
    checkLockPackage(root, pkg, lockValue),
    checkDatabase(root, wranglerRead.state === 'valid' ? wrangler : null),
    checkSecrets(root, lockValue, context.registry),
  ];
  return { checks, lockDiagnostics: lock.kind === 'invalid' ? lock.diagnostics : [] };
}

const SEVERITY: Record<CheckStatus, Diagnostic['severity'] | null> = { ok: null, warning: 'warning', error: 'error', unknown: 'warning', 'not-applicable': null };

/** Where a check's diagnostic points, when it is about one file. */
const SOURCE_PATH: Partial<Record<DoctorCheck['id'], string>> = {
  'config-package-json': 'package.json',
  'config-wrangler': 'wrangler.jsonc',
  'config-drizzle': 'drizzle.config.ts',
  'lock-modules': LOCK_PATH,
  'lock-core': CORE_RECORD_PATH,
  'lock-package': 'package-lock.json',
};

export function summarize(checks: DoctorCheck[]): DoctorData['summary'] {
  const count = (s: CheckStatus) => checks.filter((c) => c.status === s).length;
  return { ok: count('ok'), warning: count('warning'), error: count('error'), unknown: count('unknown'), notApplicable: count('not-applicable') };
}

export const command = defineCommand<DoctorData>({
  name: 'doctor',
  summary: 'Diagnose the runtime, lock, configuration, local database and secrets (read-only)',
  description: [
    'Checks this Node.js against package.json engines.node, the installed TypeScript 7 compiler and Wrangler against their pins, the configuration files (package.json, wrangler.jsonc, drizzle.config.ts), the module lock and .studio/core.json, package-lock.json, the migrations applied to the local D1 database, and whether the secrets the installed modules need are set (names only; values are never printed).',
    'Read-only: nothing in the project or its database is changed (the only write is the one operation log line every kata command appends), kata doctor starts no program (no npm, Wrangler, drizzle-kit or Python) and nothing is sent over the network. A database that cannot be read is reported as unknown, never as "nothing to apply". Exit 0 when no check fails (warnings included), 2 when a check fails.',
  ],
  positionals: [],
  options: {},
  requiresProject: true,
  dataSchema: DoctorDataSchema,
  run(context) {
    const { checks, lockDiagnostics } = diagnose(context);
    const diagnostics: Diagnostic[] = [];
    for (const c of checks) {
      const severity = SEVERITY[c.status];
      if (severity === null) continue;
      const sourcePath = SOURCE_PATH[c.id];
      diagnostics.push({ ruleId: `doctor/${c.id}`, severity, ...(sourcePath ? { sourcePath } : {}), message: c.message });
    }
    diagnostics.push(...lockDiagnostics);
    const failed = checks.some((c) => c.status === 'error') || diagnostics.some((d) => d.severity === 'error');
    return { status: failed ? 'incompatible' : 'ok', diagnostics, data: { summary: summarize(checks), checks } };
  },
  render(result) {
    const d = result.data;
    if (!d) return [];
    const width = Math.max(...d.checks.map((c) => c.id.length));
    return [
      ...d.checks.flatMap((c) => [
        `${c.status.padEnd(14)} ${c.id.padEnd(width)}  ${c.message}`,
        // The names of unset required secrets are data (requiredSecrets), not part of the bounded message.
        ...(c.id === 'secrets' ? c.requiredSecrets.filter((r) => r.required && r.state === 'unset').map((r) => `${''.padEnd(14)} ${''.padEnd(width)}  not set: ${r.name} (${r.module})`) : []),
      ]),
      `${d.summary.ok} ok, ${d.summary.warning} warning, ${d.summary.error} error, ${d.summary.unknown} unknown, ${d.summary.notApplicable} not applicable`,
    ];
  },
});
