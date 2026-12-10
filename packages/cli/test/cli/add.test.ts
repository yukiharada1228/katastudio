// kata add --dry-run (E32-02). AT01: the same project state gives the same planDigest and plan, twice. AT02: a
// dependency cycle, a coreCompatibility mismatch and an unknown module are each refused with a reason. AT03: the work
// tree (with .git), the Git index and the local database file are byte-for-byte and metadata-for-metadata the same
// before and after a dry-run. Also: conflict (exit 3), no-op (already installed), symlinked target, no --dry-run,
// an unreadable lock, and that nothing from the user's files reaches the output.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AddDataSchema, type AddData } from '../../src/commands/add.ts';
import type { ModuleManifest } from '../../src/contracts/manifest.ts';
import { CommandOutputSchema, type CommandOutput } from '../../src/contracts/output.ts';
import { clone, fixture } from '../helpers.ts';
import { expectGolden } from './golden.ts';
import { buildRegistry, installAuth, kata, makeProject, tempDir, treeDigest, writeFile } from './helpers.ts';

const registry = buildRegistry(tempDir('add-registry'));
const DB_FILE = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/0123abcd.sqlite';

/** A starter-shaped project ready for `kata add auth`: integration point files, an empty lock with the core version, a local database. */
function addProject(prefix: string, deps: Record<string, string> = {}): string {
  const project = makeProject(tempDir(prefix));
  if (Object.keys(deps).length > 0)
    writeFile(project, 'package.json', `${JSON.stringify({ name: 'my-app', private: true, dependencies: deps, devDependencies: { '@katastudio/cli': '0.0.0' } }, null, 2)}\n`);
  writeFile(project, 'apps/api/src/db-schema.ts', '// database schema index\n');
  writeFile(project, '.studio/modules.lock.json', `${JSON.stringify({ schemaVersion: 1, coreVersion: '0.1.0', modules: [] }, null, 2)}\n`);
  writeFile(project, DB_FILE, Buffer.from('SQLite format 3\u0000 fixture rows'));
  return project;
}

// No automatic maintenance or gc after a commit: Git runs it detached, and its lock files under .git/objects would
// race with treeDigest's walk of the work tree (ENOENT on a vanished maintenance.lock in CI).
function git(cwd: string, ...args: string[]): string {
  const config = ['user.name=kata-test', 'user.email=kata-test@example.invalid', 'commit.gpgsign=false', 'maintenance.auto=false', 'gc.auto=0'];
  const r = spawnSync('git', [...config.flatMap((c) => ['-c', c]), ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout;
}

async function addJson(cwd: string, argv: string[], reg = registry) {
  const r = await kata(['add', ...argv, '--json'], { cwd, registry: reg });
  const out = JSON.parse(r.stdout) as CommandOutput & { data?: AddData };
  const checked = CommandOutputSchema.safeParse(out);
  expect(checked.success, JSON.stringify(checked.error?.issues)).toBe(true);
  if (out.data !== undefined) expect(AddDataSchema.safeParse(out.data).success).toBe(true);
  return { ...r, out };
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

describe('kata add --dry-run --json', () => {
  it('AT01: twice on the same project state gives the same planDigest and the same plan (golden)', async () => {
    const project = addProject('at01');
    const first = await addJson(project, ['auth', '--dry-run']);
    const second = await addJson(project, ['auth', '--dry-run']);
    expect(first.code).toBe(0);
    expect(first.stderr).toBe('');
    expect(first.out).toMatchObject({ command: 'add', status: 'planned', exitCode: 0, dryRun: true });
    expect(second.out.planDigest).toBe(first.out.planDigest);
    expect(second.stdout).toBe(first.stdout);
    expect(first.out.changes?.map((c) => [c.path, c.action, c.preimageSha256])).toEqual([
      ['apps/web/src/auth/sign-in.tsx', 'create', null],
      ['packages/modules/auth/adapters/better-auth.ts', 'create', null],
      ['packages/modules/auth/adapters/schema.ts', 'create', null],
      ['packages/modules/auth/domain/user.ts', 'create', null],
      ['packages/modules/auth/index.ts', 'create', null],
    ]);
    expect(first.out.data).toMatchObject({
      request: { module: 'auth', version: null },
      coreVersion: '0.1.0',
      modules: [{ name: 'auth', version: '1.0.0', reason: 'requested', installSeq: 0 }],
      migrations: [{ module: 'auth', engine: 'drizzle-kit' }],
      requiredSecrets: [
        { module: 'auth', name: 'BETTER_AUTH_SECRET', required: true },
        { module: 'auth', name: 'GOOGLE_CLIENT_SECRET', required: false },
      ],
    });
    expect(first.out.data?.reads.map((r) => r.path)).toEqual(['.studio/modules.lock.json', 'apps/api/src/composition.ts', 'apps/api/src/db-schema.ts', 'package.json']);
    expectGolden('add-auth-dry-run.json', first.stdout);

    // Text mode is a view of the same plan.
    const text = await kata(['add', 'auth', '--dry-run'], { cwd: project, registry });
    expect(text.code).toBe(0);
    expect(text.stdout).toContain(`plan ${first.out.planDigest}`);
    expect(text.stdout).toContain('dry-run: nothing was written');
  });

  it('AT01 inside Git: the plan binds HEAD (revision.base), and the same HEAD gives the same plan', async () => {
    const project = addProject('at01-git');
    git(project, 'init', '-q');
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '-m', 'init');
    const head = git(project, 'rev-parse', 'HEAD').trim();
    const a = await addJson(project, ['auth', '--dry-run']);
    const b = await addJson(project, ['auth', '--dry-run']);
    expect(a.out.revision).toEqual({ base: head, dirty: false });
    expect(b.stdout).toBe(a.stdout);
    git(project, 'commit', '-q', '--allow-empty', '-m', 'next');
    expect((await addJson(project, ['auth', '--dry-run'])).out.planDigest).not.toBe(a.out.planDigest);
  });

  describe('AT02: refused with a reason', () => {
    const manifest = (name: string, over: Partial<ModuleManifest>): ModuleManifest => ({
      ...clone(fixture<ModuleManifest>('manifest/auth.valid.json')),
      name,
      provides: [name],
      files: [{ source: 'templates/index.ts', target: `packages/modules/${name}/index.ts`, sha256: '0'.repeat(64), module: name, layer: 'public-index' }],
      integrationPoints: [],
      migration: { required: false },
      checks: ['typecheck'],
      dependencies: { npm: {}, pypi: {} },
      ...over,
    });
    const special = buildRegistry(tempDir('add-registry-at02'), [
      manifest('cyc-a', { requires: ['core', 'cyc-b'] }),
      manifest('cyc-b', { requires: ['cyc-c'] }),
      manifest('cyc-c', { requires: ['cyc-a'] }),
      manifest('future', { coreCompatibility: '>=0.2.0 <0.3.0' }),
    ]);

    it.each([
      ['a dependency cycle', 'cyc-a', 'incompatible', 'kata/dependency-cycle', 'dependency cycle: cyc-a -> cyc-b -> cyc-c -> cyc-a (via cyc-a)'],
      ['coreCompatibility that excludes the project core', 'future@1.0.0', 'incompatible', 'kata/core-incompatible', 'future@1.0.0 requires core >=0.2.0 <0.3.0; this project has core 0.1.0'],
      ['an unknown module', 'billing', 'invalid-input', 'kata/unknown-module', 'billing is not a module of the registry bundled with this kata CLI'],
    ])('%s', async (_label, module, status, ruleId, message) => {
      const project = addProject('at02');
      const before = treeDigest(project);
      const { code, out } = await addJson(project, [module, '--dry-run'], special);
      expect(code).toBe(2);
      expect(out).toMatchObject({ status, dryRun: true, planDigest: null, diagnostics: [{ ruleId, severity: 'error', message }] });
      expect(out.data).toBeUndefined();
      expect(treeDigest(project)).toBe(before);
    });
  });

  it('AT03: work tree (with .git), Git index and local database are unchanged by dry-runs that plan, conflict and refuse', async () => {
    const project = addProject('at03');
    git(project, 'init', '-q');
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '-m', 'init');
    writeFile(project, 'apps/api/src/composition.ts', '// uncommitted edit\n'); // a dirty tree, so that git status has work to do
    const index = () => sha(readFileSync(join(project, '.git', 'index')));
    const db = () => sha(readFileSync(join(project, DB_FILE)));
    const before = { tree: treeDigest(project), index: index(), db: db() };
    expect((await addJson(project, ['auth', '--dry-run'])).code).toBe(0);
    expect((await addJson(project, ['nope', '--dry-run'])).code).toBe(2);
    expect((await addJson(project, ['auth'])).code).toBe(2); // no --dry-run: refused before anything
    writeFile(project, 'packages/modules/auth/index.ts', '// mine\n');
    const mid = { tree: treeDigest(project), index: index(), db: db() };
    expect((await addJson(project, ['auth', '--dry-run'])).code).toBe(3);
    expect({ tree: treeDigest(project), index: index(), db: db() }).toEqual(mid);
    expect(mid.index).toBe(before.index);
    expect(mid.db).toBe(before.db);
  });

  it('a file the module places that already exists with other content is a conflict (exit 3), with its hashes', async () => {
    const project = addProject('conflict');
    writeFile(project, 'packages/modules/auth/index.ts', '// my own index\n');
    const { code, out } = await addJson(project, ['auth', '--dry-run']);
    expect(code).toBe(3);
    expect(out.status).toBe('conflict');
    expect(out.planDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(out.conflicts).toEqual([{ path: 'packages/modules/auth/index.ts', expectedSha256: null, actualSha256: sha(Buffer.from('// my own index\n')) }]);
    expect(out.diagnostics).toEqual([
      { ruleId: 'kata/target-exists', severity: 'error', sourcePath: 'packages/modules/auth/index.ts', message: 'auth places packages/modules/auth/index.ts, which already exists with other content. Nothing was changed; move or rename your file, then plan again.' },
    ]);
    expect(out.changes?.map((c) => c.path)).not.toContain('packages/modules/auth/index.ts');
  });

  it('a file already in place with the template content is not written but stays attributed to its module (data.files state unchanged)', async () => {
    const project = addProject('unchanged');
    writeFile(project, 'packages/modules/auth/domain/user.ts', '// auth templates/domain/user.ts\n');
    const { code, out } = await addJson(project, ['auth', '--dry-run']);
    expect(code).toBe(0);
    expect(out.status).toBe('planned');
    expect(out.changes?.map((c) => c.path)).not.toContain('packages/modules/auth/domain/user.ts');
    expect(out.data?.files).toContainEqual({ path: 'packages/modules/auth/domain/user.ts', module: 'auth', source: 'templates/domain/user.ts', state: 'unchanged' });
    expect(out.data?.reads).toContainEqual({ path: 'packages/modules/auth/domain/user.ts', sha256: sha(Buffer.from('// auth templates/domain/user.ts\n')) });
  });

  it('edge: the installed version again is a no-op plan (already-applied, exit 0)', async () => {
    const project = addProject('noop');
    writeFile(project, 'apps/api/src/db-schema.ts', '// database schema index\n');
    installAuth(project, registry.manifestSha256.auth!);
    const { code, out } = await addJson(project, ['auth@1.0.0', '--dry-run']);
    expect(code).toBe(0);
    expect(out).toMatchObject({ status: 'already-applied', changes: [], data: { alreadyInstalled: true, modules: [] }, diagnostics: [{ ruleId: 'kata/already-installed', severity: 'info' }] });
  });

  it('security: a symlinked module directory is refused (exit 2) and nothing outside the project is touched', async () => {
    const project = addProject('symlink');
    const outside = tempDir('outside');
    mkdirSync(join(project, 'packages/modules'), { recursive: true });
    symlinkSync(outside, join(project, 'packages/modules/auth'));
    const before = treeDigest(outside);
    const { code, out } = await addJson(project, ['auth', '--dry-run']);
    expect(code).toBe(2);
    expect(out.status).toBe('incompatible');
    expect(out.diagnostics.map((d) => [d.ruleId, d.sourcePath])).toEqual([
      ['kata/unsafe-target', 'packages/modules/auth/domain/user.ts'],
      ['kata/unsafe-target', 'packages/modules/auth/adapters/better-auth.ts'],
      ['kata/unsafe-target', 'packages/modules/auth/adapters/schema.ts'],
      ['kata/unsafe-target', 'packages/modules/auth/index.ts'],
    ]);
    expect(treeDigest(outside)).toBe(before);
  });

  it('refusals: no --dry-run, a malformed request, an unreadable lock, no lock (core version unknown)', async () => {
    const project = addProject('refusals');
    expect((await addJson(project, ['auth'])).out).toMatchObject({ status: 'invalid-input', dryRun: false, diagnostics: [{ ruleId: 'kata/apply-not-available' }] });
    const malformed = await addJson(project, ['Kata-Canary-Secret@^1', '--dry-run']);
    expect(malformed.out).toMatchObject({ status: 'invalid-input', diagnostics: [{ ruleId: 'kata/invalid-request' }] });
    expect(malformed.stdout).not.toContain('Canary');
    writeFile(project, '.studio/modules.lock.json', '{ broken');
    expect((await addJson(project, ['auth', '--dry-run'])).out).toMatchObject({ status: 'recovery-pending', exitCode: 5, dryRun: true, diagnostics: [{ ruleId: 'lock/unreadable' }] });
    const noLock = makeProject(tempDir('nolock'));
    expect((await addJson(noLock, ['auth', '--dry-run'])).out).toMatchObject({ status: 'incompatible', diagnostics: [{ ruleId: 'kata/core-version-unknown' }] });
  });

  it('nothing from the user\'s files reaches the output: a dependency version in package.json is not echoed', async () => {
    const project = addProject('canary', { 'better-auth': 'kata-canary-7f3a9c1e5b2d' });
    const r = await addJson(project, ['auth', '--dry-run']);
    expect(r.out).toMatchObject({ status: 'incompatible', diagnostics: [{ ruleId: 'kata/dependency-version-conflict', sourcePath: 'package.json' }] });
    expect(r.stdout + r.stderr).not.toContain('kata-canary');
    expect(r.stdout).not.toContain(project);
  });

  it('the real executable with the shipped registry: kata add auth --dry-run --json is an unknown module (exit 2), nothing written', () => {
    const project = addProject('bin');
    const before = treeDigest(project);
    const bin = fileURLToPath(new URL('../../src/bin.ts', import.meta.url));
    const r = spawnSync(process.execPath, ['--conditions=source', bin, 'add', 'auth', '--dry-run', '--json'], { cwd: project, encoding: 'utf8', timeout: 30_000 });
    expect(r.status).toBe(2);
    expect(r.stderr).toBe('');
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'invalid-input', diagnostics: [{ ruleId: 'kata/unknown-module' }] });
    expect(treeDigest(project)).toBe(before);
  });
});
