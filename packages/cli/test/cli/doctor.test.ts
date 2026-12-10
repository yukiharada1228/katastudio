// E32-07: kata doctor --json. AT01 (a sound project: every check ok, exit 0, no file or database changed), AT02 (a
// Node.js version the project does not accept: reported as an error), AT03 (a required secret not set: only its
// name and "not set" are printed, never a value), and the test plan: normal (no Python -> not-applicable), edge
// (local database not created yet), failure (a configuration file with a syntax error is a diagnosis, not a crash),
// security (a canary placed in the secrets file, the configuration and the database never reaches the output) and
// regression (golden --json output).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { CORE_RECORD_PATH } from '../../src/contracts/core.ts';
import { CommandOutputSchema, type CommandOutput } from '../../src/contracts/output.ts';
import { diagnose, DoctorDataSchema, miniflareObjectId, satisfiesRange, stripJsonc, summarize, type DoctorCheck, type DoctorData } from '../../src/commands/doctor.ts';
import { verifyBundledRegistry } from '../../src/registry/verify.ts';
import { CANARY } from '../helpers.ts';
import { expectGolden } from './golden.ts';
import { buildRegistry, installAuth, kata, tempDir, treeDigest, writeFile } from './helpers.ts';

const registry = buildRegistry(tempDir('registry'));
const NODE = process.versions.node;
const MIGRATION = '20261210171550_init';
const DB_DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
const DB_FILE = `${DB_DIR}/${miniflareObjectId('DB')}.sqlite`;

const WRANGLER_JSONC = `{
  // Local-only Workers configuration (a comment, and a trailing comma below).
  "name": "my-app",
  "main": "apps/api/src/index.ts",
  "compatibility_date": "2026-11-01",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "my-app-local",
      "migrations_dir": "migrations",
      "migrations_pattern": "migrations/*/migration.sql",
    },
  ],
}
`;

const DRIZZLE_CONFIG = `import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./apps/api/src/db-schema.ts",
  out: "./migrations",
});
`;

interface ProjectOptions {
  engines?: string;
  extraDevDependencies?: Record<string, string>;
  database?: 'applied' | 'none';
}

/** A project shaped like `kata init` + `npm ci` + `npm run db:migrate:local` leave it, without the real packages. */
function doctorProject(name: string, opts: ProjectOptions = {}): string {
  const root = tempDir(`doctor-${name}`);
  const devDependencies = {
    '@katastudio/cli': '0.0.0',
    '@typescript/native': 'npm:typescript@7.0.2',
    'drizzle-kit': '1.0.0-rc.6',
    wrangler: '4.167.0',
    ...opts.extraDevDependencies,
  };
  const pkg = { name: 'my-app', version: '0.0.0', private: true, type: 'module', engines: { node: opts.engines ?? '>=26.0.0 <27' }, devDependencies };
  writeFile(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  writeFile(root, 'package-lock.json', `${JSON.stringify({ name: 'my-app', version: '0.0.0', lockfileVersion: 3, requires: true, packages: { '': { ...pkg, type: undefined } } }, null, 2)}\n`);
  writeFile(root, 'wrangler.jsonc', WRANGLER_JSONC);
  writeFile(root, 'drizzle.config.ts', DRIZZLE_CONFIG);
  writeFile(root, `migrations/${MIGRATION}/migration.sql`, 'CREATE TABLE `note` (`id` text PRIMARY KEY);\n');
  writeFile(root, `migrations/${MIGRATION}/snapshot.json`, '{}\n');
  writeFile(root, '.studio/modules.lock.json', `${JSON.stringify({ schemaVersion: 1, coreVersion: '0.1.0', modules: [] }, null, 2)}\n`);
  writeFile(
    root,
    CORE_RECORD_PATH,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        template: { name: 'core', version: '0.1.0', treeSha256: 'a'.repeat(64), snapshotSha256: 'b'.repeat(64), source: { package: 'kata-starter', path: 'packages/starter' } },
        cliVersion: '0.0.0',
        projectName: 'my-app',
      },
      null,
      2,
    )}\n`,
  );
  writeFile(root, 'node_modules/@typescript/native/package.json', '{ "name": "typescript", "version": "7.0.2" }\n');
  writeFile(root, 'node_modules/@typescript/native/bin/tsc', '#!/usr/bin/env node\n');
  writeFile(root, 'node_modules/wrangler/package.json', '{ "name": "wrangler", "version": "4.167.0" }\n');
  if (opts.database !== 'none') createDatabase(root, [`${MIGRATION}/migration.sql`]);
  return root;
}

/** The local D1 database as Wrangler leaves it after applying migrations (WAL mode, d1_migrations). */
function createDatabase(root: string, applied: string[], extraSql = ''): void {
  writeFile(root, `${DB_DIR}/.keep`, '');
  rmSync(join(root, DB_DIR, '.keep'));
  const db = new DatabaseSync(join(root, DB_FILE));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);');
  db.exec('CREATE TABLE note (id text PRIMARY KEY);');
  for (const n of applied) db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(n);
  if (extraSql) db.exec(extraSql);
  db.close();
}

/** SHA-256 of every file next to the database (main, -wal, -shm), to prove the database was not touched. */
function databaseDigest(root: string): Record<string, string> {
  const dir = join(root, DB_DIR);
  return Object.fromEntries(readdirSync(dir).sort().map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')]));
}

async function doctor(cwd: string, argv: string[] = []) {
  const r = await kata(['doctor', '--json', ...argv], { cwd, registry });
  const out = JSON.parse(r.stdout) as CommandOutput & { data: DoctorData };
  expect(CommandOutputSchema.safeParse(out).success).toBe(true);
  expect(DoctorDataSchema.safeParse(out.data).success).toBe(true);
  const check = <I extends DoctorCheck['id']>(id: I) => out.data.checks.find((c) => c.id === id) as Extract<DoctorCheck, { id: I }>;
  return { ...r, out, check };
}

/** Golden output with this Node.js version replaced, so the file does not depend on the patch release CI runs. */
const normalized = (stdout: string) => stdout.split(NODE).join('<node-version>');

function expectNoLeak(r: { stdout: string; stderr: string }, project: string) {
  for (const s of [r.stdout, r.stderr]) {
    expect(s).not.toContain(CANARY);
    expect(s).not.toContain(project);
  }
}

describe('kata doctor --json', () => {
  it('AT01: a sound project: every check ok (Python not applicable), exit 0, no file or database changed', async () => {
    const project = doctorProject('ok');
    const before = treeDigest(project);
    const dbBefore = databaseDigest(project);
    const { code, stdout, stderr, out } = await doctor(project);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(out.status).toBe('ok');
    expect(out.diagnostics).toEqual([]);
    expect(out.data.checks.map((c) => [c.id, c.status])).toEqual([
      ['runtime-node', 'ok'],
      ['runtime-typescript', 'ok'],
      ['runtime-wrangler', 'ok'],
      ['runtime-python', 'not-applicable'],
      ['config-package-json', 'ok'],
      ['config-wrangler', 'ok'],
      ['config-drizzle', 'ok'],
      ['lock-modules', 'ok'],
      ['lock-core', 'ok'],
      ['lock-package', 'ok'],
      ['database-local', 'ok'],
      ['secrets', 'ok'],
    ]);
    expect(out.data.summary).toEqual({ ok: 11, warning: 0, error: 0, unknown: 0, notApplicable: 1 });
    expectGolden('doctor-ok.json', normalized(stdout));
    expect(treeDigest(project)).toBe(before);
    expect(databaseDigest(project)).toEqual(dbBefore);
    // The operation log (ADR-030) is the one write of a run, made by the frame, as for every command.
    expect(readdirSync(join(project, '.studio')).sort()).toEqual(['core.json', 'logs', 'modules.lock.json']);
  });

  it('AT01 (text): without --json the report goes to stdout, nothing to stderr, exit 0', async () => {
    const project = doctorProject('text');
    const r = await kata(['doctor'], { cwd: project, registry });
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expect(r.stdout).toContain('11 ok, 0 warning, 0 error, 0 unknown, 1 not applicable');
  });

  it('AT02: a Node.js version the project does not accept is reported as an error (exit 2)', async () => {
    const project = doctorProject('node', { engines: '>=99.0.0 <100' });
    const { code, stdout, out, check } = await doctor(project);
    expect(code).toBe(2);
    expect(out.status).toBe('incompatible');
    expect(check('runtime-node')).toMatchObject({ status: 'error', required: '>=99.0.0 <100', actual: NODE });
    expect(out.diagnostics).toEqual([expect.objectContaining({ ruleId: 'doctor/runtime-node', severity: 'error' })]);
    expectGolden('doctor-node-mismatch.json', normalized(stdout));
  });

  it('AT02 (in-process): an older Node.js against the starter engines range is an error', () => {
    const project = doctorProject('node-inprocess');
    const v = verifyBundledRegistry(registry);
    if (!v.ok) throw new Error('fixture registry');
    const node = (version: string) => diagnose({ projectRoot: project, registry: v.registry }, version).checks[0]!;
    expect(node('24.11.0')).toMatchObject({ id: 'runtime-node', status: 'error' });
    expect(node('27.0.0')).toMatchObject({ id: 'runtime-node', status: 'error' });
    expect(node('26.0.0')).toMatchObject({ id: 'runtime-node', status: 'ok' });
  });

  it('AT03: a required secret that is not set: its name and "not set" only, never a value (exit 2)', async () => {
    const project = doctorProject('secrets', { extraDevDependencies: { 'better-auth': '1.7.29' } });
    installAuth(project, registry.manifestSha256.auth!);
    // The required secret is empty; the optional one and an unrelated variable hold the canary.
    writeFile(project, '.dev.vars', `BETTER_AUTH_SECRET=\nGOOGLE_CLIENT_SECRET="${CANARY}"\nexport OTHER_TOKEN=${CANARY}\n`);
    const before = treeDigest(project);
    const { code, stdout, stderr, check } = await doctor(project);
    expect(code).toBe(2);
    expect(check('secrets')).toEqual({
      id: 'secrets',
      status: 'error',
      message: '1 required secret(s) not set in .dev.vars (requiredSecrets names them)',
      source: '.dev.vars',
      requiredSecrets: [
        { module: 'auth', name: 'BETTER_AUTH_SECRET', required: true, state: 'unset' },
        { module: 'auth', name: 'GOOGLE_CLIENT_SECRET', required: false, state: 'set' },
      ],
    });
    expect(stdout).not.toContain('OTHER_TOKEN');
    expectNoLeak({ stdout, stderr }, project);
    expectGolden('doctor-secret-unset.json', normalized(stdout));
    expect(treeDigest(project)).toBe(before);
    // Text mode as well.
    const human = await kata(['doctor'], { cwd: project, registry });
    expect(human.code).toBe(2);
    expectNoLeak(human, project);
    expect(human.stdout).toContain('not set: BETTER_AUTH_SECRET (auth)');
  });

  it('AT03: with no secrets file the required secret is unset; once set it is ok', async () => {
    const project = doctorProject('secrets-file', { extraDevDependencies: { 'better-auth': '1.7.29' } });
    installAuth(project, registry.manifestSha256.auth!);
    expect((await doctor(project)).check('secrets')).toMatchObject({ status: 'error', source: 'none' });
    writeFile(project, '.env', `BETTER_AUTH_SECRET=${CANARY}\n`);
    const r = await doctor(project);
    expect(r.check('secrets')).toMatchObject({ status: 'ok', source: '.env' });
    expect(r.code).toBe(0);
    expectNoLeak(r, project);
    // .dev.vars wins over .env (Wrangler reads one or the other).
    writeFile(project, '.dev.vars', 'GOOGLE_CLIENT_SECRET=x\n');
    expect((await doctor(project)).check('secrets')).toMatchObject({ status: 'error', source: '.dev.vars' });
    // A symlinked secrets file is not followed: unknown, not a guess.
    rmSync(join(project, '.dev.vars'));
    symlinkSync(join(project, '.env'), join(project, '.dev.vars'));
    expect((await doctor(project)).check('secrets')).toMatchObject({ status: 'unknown', requiredSecrets: [{ state: 'unknown' }, { state: 'unknown' }] });
  });

  it('normal: Python is not applicable without pyproject.toml, unknown with one (no program is run)', async () => {
    const project = doctorProject('python');
    expect((await doctor(project)).check('runtime-python')).toMatchObject({ status: 'not-applicable', pyproject: false });
    writeFile(project, 'pyproject.toml', '[project]\nname = "x"\n');
    const r = await doctor(project);
    expect(r.check('runtime-python')).toMatchObject({ status: 'unknown', pyproject: true });
    expect(r.code).toBe(0);
  });

  it('edge: a local database not created yet is uninitialized with every migration pending (warning, exit 0)', async () => {
    const project = doctorProject('uninit', { database: 'none' });
    const before = treeDigest(project);
    const { code, stdout, check } = await doctor(project);
    expect(code).toBe(0);
    expect(check('database-local')).toMatchObject({ status: 'warning', database: 'uninitialized', migrationsTotal: 1, applied: 0, pending: [MIGRATION], appliedButMissing: 0 });
    expectGolden('doctor-db-uninitialized.json', normalized(stdout));
    expect(treeDigest(project)).toBe(before);
  });

  it('edge: pending and unknown-to-migrations entries are counted', async () => {
    const project = doctorProject('pending', { database: 'none' });
    createDatabase(project, ['20250101000000_gone/migration.sql']);
    writeFile(project, 'migrations/20261211000000_more/migration.sql', 'SELECT 1;\n');
    expect((await doctor(project)).check('database-local')).toMatchObject({
      status: 'warning',
      database: 'initialized',
      migrationsTotal: 2,
      applied: 0,
      pending: [MIGRATION, '20261211000000_more'],
      appliedButMissing: 1,
    });
  });

  it('edge: a database left in WAL by a writer that did not close is read without touching any of its files', async () => {
    const project = doctorProject('wal', { database: 'none' });
    writeFile(project, `${DB_DIR}/.keep`, '');
    rmSync(join(project, DB_DIR, '.keep'));
    const script = `const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.argv[1]);
      db.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);");
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run('${MIGRATION}/migration.sql'); process.exit(0);`;
    expect(spawnSync(process.execPath, ['-e', script, join(project, DB_FILE)]).status).toBe(0);
    const files = databaseDigest(project);
    expect(Object.keys(files).some((f) => f.endsWith('-wal'))).toBe(true);
    const before = treeDigest(project);
    const { check } = await doctor(project);
    expect(check('database-local')).toMatchObject({ status: 'ok', database: 'initialized', applied: 1, pending: [] });
    expect(databaseDigest(project)).toEqual(files);
    expect(treeDigest(project)).toBe(before);
  });

  it('failure: an unreadable database is unknown, never "nothing to apply"', async () => {
    const project = doctorProject('corrupt', { database: 'none' });
    writeFile(project, DB_FILE, `not a database ${CANARY}\n`.repeat(200));
    const r = await doctor(project);
    expect(r.check('database-local')).toMatchObject({ status: 'unknown', database: 'unknown', applied: null, pending: null, appliedButMissing: null });
    expect(r.code).toBe(0);
    expect(r.out.diagnostics).toEqual([expect.objectContaining({ ruleId: 'doctor/database-local', severity: 'warning' })]);
    expectNoLeak(r, project);
    // Another Wrangler's database next to it: unknown as well.
    const other = doctorProject('other-db', { database: 'none' });
    writeFile(other, `${DB_DIR}/${'f'.repeat(64)}.sqlite`, '');
    expect((await doctor(other)).check('database-local')).toMatchObject({ status: 'unknown' });
  });

  it('failure: a configuration file with a syntax error is reported as a diagnosis (exit 2), without its content', async () => {
    const project = doctorProject('syntax');
    writeFile(project, 'wrangler.jsonc', `{ "name": "${CANARY}", "d1_databases": [ \n`);
    const before = treeDigest(project);
    const r = await doctor(project);
    expect(r.code).toBe(2);
    expect(r.check('config-wrangler')).toMatchObject({ status: 'error', state: 'syntax-error' });
    // The database cannot be located without the configuration: unknown, not "nothing to apply".
    expect(r.check('database-local')).toMatchObject({ status: 'unknown', pending: null });
    expectNoLeak(r, project);
    expect(treeDigest(project)).toBe(before);

    writeFile(project, 'package.json', `{ "name": "${CANARY}", `);
    const p = await doctor(project);
    expect(p.check('config-package-json')).toMatchObject({ status: 'error', state: 'syntax-error' });
    expectNoLeak(p, project);
  });

  it('failure: configuration of the wrong shape, missing files, version drift and a stale package-lock.json', async () => {
    const project = doctorProject('shape');
    writeFile(project, 'wrangler.jsonc', '{ "name": "x", "d1_databases": [] }\n');
    rmSync(join(project, 'drizzle.config.ts'));
    writeFile(project, 'node_modules/wrangler/package.json', '{ "version": "4.100.0" }\n');
    writeFile(project, 'package-lock.json', `${JSON.stringify({ lockfileVersion: 3, packages: { '': { devDependencies: { wrangler: '4.100.0' } } } })}\n`);
    writeFile(project, CORE_RECORD_PATH, '{ "schemaVersion": 1 }\n');
    const r = await doctor(project);
    expect(r.code).toBe(2);
    expect(r.check('config-wrangler')).toMatchObject({ status: 'error', state: 'invalid' });
    expect(r.check('config-drizzle')).toMatchObject({ status: 'error', state: 'missing' });
    expect(r.check('runtime-wrangler')).toMatchObject({ status: 'error', required: '4.167.0', installed: '4.100.0' });
    expect(r.check('lock-package')).toMatchObject({ status: 'error', mismatchedDependencyNames: ['@katastudio/cli', '@typescript/native', 'drizzle-kit', 'wrangler'], mismatchedCount: 4 });
    expect(r.check('lock-core')).toMatchObject({ status: 'error', state: 'invalid' });
  });

  it('not installed (before npm ci): TypeScript 7 and Wrangler are warnings, exit 0', async () => {
    const project = doctorProject('no-modules');
    rmSync(join(project, 'node_modules'), { recursive: true });
    const r = await doctor(project);
    expect(r.code).toBe(0);
    expect(r.check('runtime-typescript')).toMatchObject({ status: 'warning', path: 'node_modules/@typescript/native/bin/tsc', installed: null });
    expect(r.check('runtime-wrangler')).toMatchObject({ status: 'warning', installed: null });
  });

  it('a broken module lock is an error with the value-free lock diagnostics, and a mismatching core record too', async () => {
    const project = doctorProject('lock');
    writeFile(project, '.studio/modules.lock.json', `{ "schemaVersion": 1, "coreVersion": "0.1.0", "modules": [], "${CANARY}": 1 }\n`);
    const r = await doctor(project);
    expect(r.code).toBe(2);
    expect(r.check('lock-modules')).toMatchObject({ status: 'error', state: 'invalid' });
    expect(r.out.diagnostics.some((d) => d.ruleId === 'lock/invalid')).toBe(true);
    expectNoLeak(r, project);
    writeFile(project, '.studio/modules.lock.json', `${JSON.stringify({ schemaVersion: 1, coreVersion: '0.2.0', modules: [] })}\n`);
    expect((await doctor(project)).check('lock-core')).toMatchObject({ status: 'error', templateVersion: '0.1.0', lockCoreVersion: '0.2.0' });
  });

  it('contract: values taken from the project never push a message out of the output contract (no internal-error)', async () => {
    // A tab or newline in engines.node is not a usable range (warning), and a range is never repeated in a message.
    for (const engines of ['>=26.0.0\n<27', '>=26.0.0\t<27']) {
      const r = await doctor(doctorProject('engines-ws', { engines }));
      expect(r.code).toBe(0);
      expect(r.check('runtime-node')).toMatchObject({ status: 'warning', required: null });
    }
    // A 140-character range: kept in `required`, the message stays within 200 characters (error and unknown forms).
    const longRange = `>=99.0.0${' '.repeat(128)}<100`;
    expect(longRange).toHaveLength(140);
    const long = await doctor(doctorProject('engines-long', { engines: longRange }));
    expect(long.code).toBe(2);
    expect(long.check('runtime-node')).toMatchObject({ status: 'error', required: longRange });
    const unknownRange = `${'^1.0.0 '.repeat(20)}`;
    expect(unknownRange).toHaveLength(140);
    const unknown = await doctor(doctorProject('engines-unknown', { engines: unknownRange }));
    expect(unknown.code).toBe(0);
    expect(unknown.check('runtime-node')).toMatchObject({ status: 'unknown', required: unknownRange });

    // Versions longer than SemverSchema's 64 characters are not read as versions; 64-character ones fit every message.
    const v64 = (base: string) => `${base}-${'a'.repeat(63 - base.length)}`;
    expect(v64('7.0.2')).toHaveLength(64);
    const versions = doctorProject('versions', { extraDevDependencies: { '@typescript/native': `npm:typescript@${v64('7.0.2')}`, wrangler: v64('4.167.0') } });
    writeFile(versions, 'node_modules/@typescript/native/package.json', `{ "version": "${v64('7.0.3')}" }\n`);
    writeFile(versions, 'node_modules/wrangler/package.json', `{ "version": "4.167.0-${'b'.repeat(80)}" }\n`);
    writeFile(versions, '.studio/modules.lock.json', `${JSON.stringify({ schemaVersion: 1, coreVersion: v64('0.2.0'), modules: [] })}\n`);
    const core = JSON.parse(readFileSync(join(versions, CORE_RECORD_PATH), 'utf8')) as { template: { version: string } };
    core.template.version = v64('0.1.0');
    writeFile(versions, CORE_RECORD_PATH, `${JSON.stringify(core)}\n`);
    const vr = await doctor(versions);
    expect(vr.code).toBe(2);
    expect(vr.check('runtime-typescript')).toMatchObject({ status: 'error', required: v64('7.0.2'), installed: v64('7.0.3') });
    expect(vr.check('runtime-wrangler')).toMatchObject({ status: 'warning', required: v64('4.167.0'), installed: null });
    expect(vr.check('lock-core')).toMatchObject({ status: 'error', templateVersion: v64('0.1.0'), lockCoreVersion: v64('0.2.0') });
    // A pin longer than 64 characters is not an exact pin.
    const longPin = doctorProject('long-pin', { extraDevDependencies: { wrangler: `4.167.0-${'c'.repeat(80)}` } });
    expect((await doctor(longPin)).check('runtime-wrangler')).toMatchObject({ status: 'warning', required: null });

    // The longest fixed reason for an unknown database (wrangler.jsonc migrations settings) fits as well.
    const migrations = doctorProject('migrations-dir');
    writeFile(migrations, 'wrangler.jsonc', WRANGLER_JSONC.replace('"migrations_dir": "migrations"', '"migrations_dir": "db"'));
    const mr = await doctor(migrations);
    expect(mr.code).toBe(2);
    expect(mr.check('database-local')).toMatchObject({ status: 'unknown', pending: null });

    // 32 unset required secrets with 64-character names: listed in requiredSecrets only, not in the message.
    const many = doctorProject('many-secrets', { extraDevDependencies: { 'better-auth': '1.7.29' } });
    installAuth(many, registry.manifestSha256.auth!);
    const v = verifyBundledRegistry(registry);
    if (!v.ok) throw new Error('fixture registry');
    const names = Array.from({ length: 32 }, (_, i) => `S${String(i).padStart(2, '0')}${'_'.repeat(61)}`);
    const wide = {
      ...v.registry,
      modules: v.registry.modules.map((m) => (m.name === 'auth' ? { ...m, manifest: { ...m.manifest, requiredSecrets: names.map((name) => ({ name, purpose: "test secret", required: true })) } } : m)),
    };
    const { checks } = diagnose({ projectRoot: many, registry: wide }, NODE);
    expect(DoctorDataSchema.safeParse({ summary: summarize(checks), checks }).success).toBe(true);
    const secrets = checks.find((c) => c.id === 'secrets') as Extract<DoctorCheck, { id: 'secrets' }>;
    expect(secrets).toMatchObject({ status: 'error', message: '32 required secret(s) not set in .dev.vars (requiredSecrets names them)' });
    expect(secrets.requiredSecrets.map((r) => r.name)).toEqual(names);
  });

  it('outside a project: invalid-input (exit 2), nothing read or written', async () => {
    const cwd = tempDir('doctor-outside');
    const r = await kata(['doctor', '--json'], { cwd, registry });
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'invalid-input', diagnostics: [{ ruleId: 'kata/not-a-project' }] });
    expect(readdirSync(cwd)).toEqual([]);
  });

  it('a project placed by the real kata init passes the configuration and lock checks', async () => {
    const parent = tempDir('doctor-init');
    const init = await kata(['init', 'my-app', '--json'], { cwd: parent });
    expect(init.code).toBe(0);
    const project = join(parent, 'my-app');
    const before = treeDigest(project);
    const r = await kata(['doctor', '--json'], { cwd: project });
    const out = JSON.parse(r.stdout) as CommandOutput & { data: DoctorData };
    expect(r.code).toBe(0);
    const status = Object.fromEntries(out.data.checks.map((c) => [c.id, c.status]));
    expect(status).toEqual({
      'runtime-node': 'ok',
      'runtime-typescript': 'warning',
      'runtime-wrangler': 'warning',
      'runtime-python': 'not-applicable',
      'config-package-json': 'ok',
      'config-wrangler': 'ok',
      'config-drizzle': 'ok',
      'lock-modules': 'ok',
      'lock-core': 'ok',
      'lock-package': 'ok',
      'database-local': 'warning',
      secrets: 'ok',
    });
    expect(treeDigest(project)).toBe(before);
  });
});

describe('helpers', () => {
  it('satisfiesRange evaluates comparators and refuses forms it does not understand', () => {
    expect(satisfiesRange('26.13.1', '>=26.0.0 <27')).toBe(true);
    expect(satisfiesRange('27.0.0', '>=26.0.0 <27')).toBe(false);
    expect(satisfiesRange('25.9.9', '>=26')).toBe(false);
    expect(satisfiesRange('26.1.0', '26.1.0')).toBe(true);
    expect(satisfiesRange('26.1.0', '>26.1.0')).toBe(false);
    expect(satisfiesRange('26.1.0', '<=26.1.0')).toBe(true);
    for (const r of ['^26.0.0', '~26.0.0', '26.x', '>=24 || >=26', '26', '', '*']) expect(satisfiesRange('26.1.0', r)).toBeNull();
  });

  it('stripJsonc keeps strings with comment markers and drops comments and trailing commas', () => {
    expect(JSON.parse(stripJsonc('{ "a": "//x/*y*/", // c\n /* d */ "b": [1,], }'))).toEqual({ a: '//x/*y*/', b: [1] });
  });

  it('miniflareObjectId matches the id the starter documents for binding DB (wrangler 4.167.0)', () => {
    // The value packages/starter/test/contract/db-scripts.test.ts pins (measured with wrangler 4.167.0, E26-02).
    expect(miniflareObjectId('DB')).toBe('e7352547963de7050bd7d94658afc4fe78b61811b7815da12d90be8e863abf4d');
  });
});
