// Plan (E32-02): golden plans, determinism (the same project state gives the same planDigest and plan), conflict
// detection with preimage hashes, the no-op plan, the refusals (registry file hash, symlink, traversal, case
// collision, integration point, dependency versions) and that planning changes nothing on disk.
import { chmodSync, mkdirSync, rmSync, symlinkSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAddPlan,
  computePlanDigest,
  planAdd,
  resolveAdd,
  takeSnapshot,
  verifyPlanDigest,
  type AddPlan,
  type ModuleSpec,
  type PlanAddResult,
  type Rejection,
} from '../src/index.ts';
import {
  BASE_REVISION,
  expectGoldenPlan,
  installedOf,
  LOCK_PATH,
  makeProject,
  noModules,
  prng,
  registryOf,
  sha,
  spec,
  tempDir,
  templateContent,
  treeDigest,
  writeFile,
  writeRegistry,
} from './helpers.ts';

const auth = spec({
  name: 'auth',
  requires: ['core', 'database'],
  provides: ['authentication', 'session'],
  npm: { 'better-auth': '1.7.29', '@better-auth/core': '1.7.29' },
  files: ['packages/modules/auth/domain/user.ts', 'packages/modules/auth/adapters/better-auth.ts', 'packages/modules/auth/index.ts', 'apps/web/src/auth/sign-in.tsx'],
  points: ['api-composition-root', 'database-schema-index'],
  migration: true,
  secrets: [
    { name: 'BETTER_AUTH_SECRET', required: true },
    { name: 'GOOGLE_CLIENT_SECRET', required: false },
  ],
  external: [{ id: 'google-oauth-client', required: false }],
});
const storage = spec({ name: 'storage', requires: ['core', 'database'], provides: ['file-storage'], files: ['packages/modules/storage/application/storage-port.ts', 'packages/modules/storage/adapters/r2.ts'], points: ['api-bindings'] });
const profile = spec({ name: 'profile', requires: ['authentication', 'file-storage'], provides: ['user-profile'], npm: { zod: '4.6.7' }, files: ['packages/modules/profile/index.ts'], points: ['api-router'] });
const ALL = [auth, storage, profile];

function setup(modules: ModuleSpec[] = ALL, deps: Record<string, string> = {}) {
  return { project: makeProject(tempDir('project'), deps), registryRoot: writeRegistry(tempDir('registry'), modules), registry: registryOf(modules) };
}

function plan(env: ReturnType<typeof setup>, module: string, installed = noModules(), version: string | null = null): PlanAddResult {
  return planAdd({
    registry: env.registry,
    registryRoot: env.registryRoot,
    installed,
    request: { module, version },
    projectRoot: env.project,
    baseRevision: BASE_REVISION,
    lockPath: LOCK_PATH,
  });
}
const ok = (r: PlanAddResult): AddPlan => {
  if (r.kind !== 'kata.add-plan') throw new Error(`expected a plan, got ${JSON.stringify(r)}`);
  return r;
};
const refused = (r: PlanAddResult): Rejection => {
  if (r.kind !== 'rejected') throw new Error('expected a rejection');
  return r;
};

describe('golden plans (tests/fixtures/module-plans/)', () => {
  it('auth into a starter-shaped project', () => {
    const env = setup();
    const p = ok(plan(env, 'auth'));
    expect(p.changes.map((c) => c.path)).toEqual([
      'apps/web/src/auth/sign-in.tsx',
      'packages/modules/auth/adapters/better-auth.ts',
      'packages/modules/auth/domain/user.ts',
      'packages/modules/auth/index.ts',
    ]);
    expect(p.conflicts).toEqual([]);
    expect(p.reads.map((r) => r.path)).toEqual([LOCK_PATH, 'apps/api/src/composition.ts', 'apps/api/src/db-schema.ts', 'package.json']);
    expectGoldenPlan('auth.plan.json', p);
  });

  it('profile pulls in auth and storage (providers first)', () => {
    const p = ok(plan(setup(), 'profile'));
    expect(p.modules.map((m) => [m.name, m.reason, m.installSeq])).toEqual([
      ['auth', 'dependency', 0],
      ['storage', 'dependency', 1],
      ['profile', 'requested', 2],
    ]);
    expectGoldenPlan('profile-with-dependencies.plan.json', p);
  });

  it('edge: the same version already installed is a no-op plan (no changes, only the reads it relies on)', () => {
    const env = setup();
    const p = ok(plan(env, 'auth', installedOf([auth]), '1.0.0'));
    expect(p).toMatchObject({ alreadyInstalled: true, modules: [], changes: [], conflicts: [], integrationEdits: [] });
    expectGoldenPlan('auth-already-installed.plan.json', p);
  });
});

describe('AT01 (engine level): the same project state gives the same planDigest and plan', () => {
  it('twice in a row, and from a copy of the registry listed in another order', () => {
    const env = setup();
    const a = ok(plan(env, 'profile'));
    const b = ok(plan({ ...env, registry: registryOf([...ALL].reverse()) }, 'profile'));
    expect(b).toEqual(a);
    expect(verifyPlanDigest(a)).toBe(true);
    expect(computePlanDigest(a)).toBe(a.planDigest);
  });

  it('the digest binds the content: any change of a field changes it, and a tampered plan fails verification', () => {
    const a = ok(plan(setup(), 'auth'));
    const tampered: AddPlan = { ...a, changes: a.changes.map((c, i) => (i === 0 ? { ...c, postimageSha256: sha('evil') } : c)) };
    expect(verifyPlanDigest(tampered)).toBe(false);
    expect(computePlanDigest(tampered)).not.toBe(a.planDigest);
  });

  it('a different project state gives a different digest (the check is not blunt)', () => {
    const env = setup();
    const before = ok(plan(env, 'auth')).planDigest;
    writeFile(env.project, 'apps/api/src/composition.ts', '// edited by the user\n');
    expect(ok(plan(env, 'auth')).planDigest).not.toBe(before);
    expect(ok({ ...ok(plan(env, 'auth')) }).baseRevision).toBe(BASE_REVISION);
  });
});

describe('conflict detection (preimage hashes)', () => {
  it('a placed file that already exists with other content is a conflict; the same content is no change', () => {
    const env = setup();
    writeFile(env.project, 'packages/modules/auth/index.ts', '// my own file\n');
    writeFile(env.project, 'packages/modules/auth/domain/user.ts', templateContent('auth', '1.0.0', 'templates/domain-user.ts'));
    const p = ok(plan(env, 'auth'));
    expect(p.conflicts).toEqual([{ path: 'packages/modules/auth/index.ts', expectedSha256: null, actualSha256: sha('// my own file\n'), module: 'auth' }]);
    expect(p.changes.map((c) => c.path)).not.toContain('packages/modules/auth/domain/user.ts');
    expect(p.reads).toContainEqual({ path: 'packages/modules/auth/domain/user.ts', sha256: sha(templateContent('auth', '1.0.0', 'templates/domain-user.ts')) });
    // The file stays attributed to its module, so apply can record it in the module lock.
    expect(p.unchanged).toEqual([
      { path: 'packages/modules/auth/domain/user.ts', sha256: sha(templateContent('auth', '1.0.0', 'templates/domain-user.ts')), module: 'auth', source: 'templates/domain-user.ts' },
    ]);
    expectGoldenPlan('auth-conflict.plan.json', p);
  });

  for (let seed = 1; seed <= 100; seed++)
    it(`property seed ${seed}: conflicts are exactly the pre-existing targets with other content`, () => {
      const random = prng(seed);
      const env = setup();
      const expected: string[] = [];
      for (const f of auth.files) {
        const roll = random();
        if (roll < 0.33) continue; // missing: created
        if (roll < 0.66) writeFile(env.project, f.target, templateContent('auth', '1.0.0', f.source)); // identical: no change
        else {
          writeFile(env.project, f.target, `// user content ${seed} ${roll}\n`);
          expected.push(f.target);
        }
      }
      const p = ok(plan(env, 'auth'));
      expect(p.conflicts.map((c) => c.path)).toEqual(expected.sort());
      // Every file of the module is accounted for exactly once: created, unchanged (attributed) or a conflict.
      expect([...p.changes, ...p.unchanged, ...p.conflicts].map((x) => x.path).sort()).toEqual(auth.files.map((f) => f.target).sort());
      expect([...p.changes, ...p.unchanged, ...p.conflicts].every((x) => x.module === 'auth')).toBe(true);
      for (const u of p.unchanged) expect(p.reads).toContainEqual({ path: u.path, sha256: u.sha256 });
      const missing = auth.files.filter((f) => !p.conflicts.some((c) => c.path === f.target) && !p.reads.some((r) => r.path === f.target)).map((f) => f.target);
      expect(p.changes.map((c) => c.path)).toEqual(missing.sort());
      expect(p.changes.every((c) => c.preimageSha256 === null)).toBe(true);
    });
});

describe('refusals', () => {
  it('failure: a registry file whose bytes do not match its manifest SHA-256 is refused (internal error)', () => {
    const env = setup();
    writeFile(env.registryRoot, 'auth/1.0.0/templates/auth-index.ts', '// tampered\n');
    const r = refused(plan(env, 'auth'));
    expect(r.status).toBe('internal-error');
    expect(r.reasons).toEqual([{ code: 'source-hash-mismatch', message: 'registry file auth@1.0.0/templates/auth-index.ts does not have the SHA-256 its manifest lists' }]);
    rmSync(join(env.registryRoot, 'auth/1.0.0/templates/auth-index.ts'));
    expect(refused(plan(env, 'auth')).reasons[0]!.message).toContain('is missing or not a regular file');
  });

  it('security: a symlinked target, a symlinked ancestor directory and a symlinked integration point file are refused', () => {
    const outside = tempDir('outside');
    const env = setup();
    mkdirSync(join(env.project, 'packages/modules'), { recursive: true });
    symlinkSync(outside, join(env.project, 'packages/modules/auth'));
    const r = refused(plan(env, 'auth'));
    expect(r.status).toBe('incompatible');
    expect(r.reasons.filter((x) => x.code === 'unsafe-target').map((x) => x.path)).toEqual([
      'packages/modules/auth/domain/user.ts',
      'packages/modules/auth/adapters/better-auth.ts',
      'packages/modules/auth/index.ts',
    ]);
    expect(r.reasons[0]!.message).toContain('symbolic link');

    const env2 = setup();
    mkdirSync(join(env2.project, 'apps/web/src/auth'), { recursive: true });
    symlinkSync(join(outside, 'x.tsx'), join(env2.project, 'apps/web/src/auth/sign-in.tsx'));
    rmSync(join(env2.project, 'apps/api/src/db-schema.ts'));
    symlinkSync(join(outside, 'schema.ts'), join(env2.project, 'apps/api/src/db-schema.ts'));
    const r2 = refused(plan(env2, 'auth'));
    expect(r2.reasons.map((x) => [x.code, x.path])).toEqual([
      ['unsafe-target', 'apps/web/src/auth/sign-in.tsx'],
      ['unsafe-target', 'apps/api/src/db-schema.ts'],
    ]);
  });

  it('security: a target that is a directory, under a file, or differs from a name on disk only by case is refused', () => {
    const env = setup();
    mkdirSync(join(env.project, 'packages/modules/auth/index.ts'), { recursive: true });
    writeFile(env.project, 'apps/web/src', 'not a directory');
    writeFile(env.project, 'packages/modules/auth/Domain/other.ts', '// user file\n');
    const reasons = refused(plan(env, 'auth')).reasons.map((x) => [x.path, x.message.replace(/^\S+ /, '')]);
    expect(reasons).toEqual([
      ['packages/modules/auth/domain/user.ts', 'differs from an existing name on disk only by case or Unicode normalization'],
      ['packages/modules/auth/index.ts', 'exists and is not a regular file'],
      ['apps/web/src/auth/sign-in.tsx', 'has an ancestor that is not a directory'],
    ]);
  });

  it('security: traversal, absolute, Git/engine-state and policy-refused targets are never planned', () => {
    for (const target of ['../outside.ts', 'packages/../../x.ts', '/etc/passwd', 'apps/.GIT/config', '.Studio/txn/x', 'packages/modules/x/./a.ts', 'café.ts'.normalize('NFD')]) {
      const evil = spec({ name: 'evil', files: [target] });
      const env = setup([evil]);
      const r = refused(plan(env, 'evil'));
      expect(r.reasons[0]).toMatchObject({ code: 'unsafe-target', path: target });
    }
    // The caller's stricter policy (the CLI passes the ADR-023 projectTargetProblem) is applied as well.
    const env = setup([auth]);
    const resolution = resolveAdd(env.registry, noModules(), { module: 'auth', version: null });
    if (resolution.kind !== 'resolved') throw new Error('unexpected');
    const snapshot = takeSnapshot({ projectRoot: env.project, registryRoot: env.registryRoot, baseRevision: null, resolution, lockPath: LOCK_PATH });
    const r = buildAddPlan(env.registry, noModules(), resolution, snapshot, { lockPath: LOCK_PATH, targetProblem: (p) => (p.startsWith('apps/web/') ? 'policy' : null) });
    expect(refused(r).reasons).toEqual([{ code: 'unsafe-target', path: 'apps/web/src/auth/sign-in.tsx', message: 'auth places a file at a path kata never writes (policy)' }]);
  });

  it('two modules placing the same path (case-insensitively), or a path an installed module owns, are refused', () => {
    const a = spec({ name: 'alpha', files: ['shared/Thing.ts'], provides: ['alpha'] });
    const b = spec({ name: 'beta', requires: ['alpha'], files: ['shared/thing.ts'] });
    expect(refused(plan(setup([a, b]), 'beta')).reasons).toEqual([{ code: 'target-collision', path: 'shared/thing.ts', message: 'beta and alpha both place shared/thing.ts (compared case-insensitively)' }]);
    const c = spec({ name: 'gamma', files: ['packages/modules/auth/index.ts'] });
    const env = setup([auth, c]);
    expect(refused(plan(env, 'gamma', installedOf([auth]))).reasons[0]).toMatchObject({ code: 'target-collision', message: 'packages/modules/auth/index.ts is recorded in the module lock as a file of auth' });
  });

  it('a placed path that is an ancestor of another placed path (file vs directory) is refused, in either order and case', () => {
    const a = spec({ name: 'alpha', provides: ['alpha'], files: ['lib/x'] });
    const b = spec({ name: 'beta', requires: ['alpha'], files: ['lib/X/y.ts'] });
    expect(refused(plan(setup([a, b]), 'beta')).reasons).toEqual([
      { code: 'target-collision', path: 'lib/X/y.ts', message: 'alpha places a file at lib/x and beta places lib/X/y.ts under it (a path cannot be both a file and a directory)' },
    ]);
    const c = spec({ name: 'gamma', provides: ['gamma'], files: ['lib/x/y.ts'] });
    const d = spec({ name: 'delta', requires: ['gamma'], files: ['lib/x'] });
    expect(refused(plan(setup([c, d]), 'delta')).reasons).toEqual([
      { code: 'target-collision', path: 'lib/x/y.ts', message: 'delta places a file at lib/x and gamma places lib/x/y.ts under it (a path cannot be both a file and a directory)' },
    ]);
    // Within one module as well.
    const e = spec({ name: 'eps', files: ['a/b', 'a/b/c/d.ts'] });
    expect(refused(plan(setup([e]), 'eps')).reasons.map((r) => r.code)).toEqual(['target-collision']);
  });

  it('a placed path under, or above, a file the module lock records is refused even when that file is gone from disk', () => {
    const owner = spec({ name: 'owner', files: ['lib/x'] });
    const under = spec({ name: 'under', files: ['lib/x/y.ts'] });
    const above = spec({ name: 'above', files: ['lib'] });
    const env = setup([owner, under, above]); // lib/x is not on disk: the lock still records it
    expect(refused(plan(env, 'under', installedOf([owner]))).reasons).toEqual([
      { code: 'target-collision', path: 'lib/x/y.ts', message: 'under places lib/x/y.ts under lib/x, which the module lock records as a file of owner' },
    ]);
    expect(refused(plan(env, 'above', installedOf([owner]))).reasons).toEqual([
      { code: 'target-collision', path: 'lib', message: 'above places a file at lib, but the module lock records lib/x under it as a file of owner' },
    ]);
  });

  for (let seed = 1; seed <= 50; seed++)
    it(`property seed ${seed}: a plan never places one path under another placed or locked path`, () => {
      const random = prng(seed);
      const segs = ['a', 'b', 'C'];
      const randomPath = () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => segs[Math.floor(random() * segs.length)]).join('/');
      const lockedSpec = spec({ name: 'locked', files: [randomPath()] });
      const mine = spec({ name: 'mine', files: [...new Set(Array.from({ length: 1 + Math.floor(random() * 3) }, randomPath))] });
      const env = setup([lockedSpec, mine]);
      const r = plan(env, 'mine', installedOf([lockedSpec]));
      const fold = (p: string) => p.toLowerCase();
      const all = [...mine.files.map((f) => fold(f.target)), fold(lockedSpec.files[0]!.target)];
      const clash = all.some((p, i) => all.some((q, j) => i !== j && (p === q || q.startsWith(`${p}/`))));
      expect(r.kind === 'rejected').toBe(clash);
      if (r.kind === 'rejected') expect(r.reasons.every((x) => x.code === 'target-collision')).toBe(true);
    });

  it('a missing integration point file is refused', () => {
    const env = setup();
    rmSync(join(env.project, 'apps/api/src/db-schema.ts'));
    expect(refused(plan(env, 'auth')).reasons).toEqual([
      { code: 'integration-point-missing', path: 'apps/api/src/db-schema.ts', message: 'auth edits integration point database-schema-index, but apps/api/src/db-schema.ts does not exist in this project' },
    ]);
  });

  it('npm dependency versions: present is recorded, another version (or a range) in package.json is refused without echoing it', () => {
    const present = ok(plan(setup(ALL, { 'better-auth': '1.7.29' }), 'auth'));
    expect(present.dependencies.npm).toEqual([
      { name: '@better-auth/core', version: '1.7.29', module: 'auth', state: 'add' },
      { name: 'better-auth', version: '1.7.29', module: 'auth', state: 'present' },
    ]);
    const r = refused(plan(setup(ALL, { 'better-auth': '^1.7.0-canary-secret' }), 'auth'));
    expect(r.reasons).toEqual([
      { code: 'dependency-version-conflict', path: 'package.json', message: 'auth needs npm better-auth@1.7.29, and package.json already declares better-auth with another version' },
    ]);
    expect(JSON.stringify(r)).not.toContain('canary-secret');
    const x = spec({ name: 'x-mod', provides: ['x'], npm: { zod: '4.0.0' } });
    const y = spec({ name: 'y-mod', requires: ['x'], npm: { zod: '4.6.7' } });
    expect(refused(plan(setup([x, y]), 'y-mod')).reasons[0]!.code).toBe('dependency-version-conflict');
    const env = setup();
    writeFile(env.project, 'package.json', '{ not json');
    expect(refused(plan(env, 'auth')).reasons[0]!.code).toBe('package-json-unreadable');
  });
});

describe('planning changes nothing (AT03 at the engine level)', () => {
  it('the project tree (content, mode, mtime, ctime) and the registry are identical before and after, also for refusals', () => {
    const env = setup();
    utimesSync(join(env.project, 'package.json'), new Date('2026-01-01T00:00:00Z'), new Date('2026-01-01T00:00:00Z'));
    writeFile(env.project, 'packages/modules/auth/index.ts', '// mine\n');
    const project = treeDigest(env.project), registry = treeDigest(env.registryRoot);
    ok(plan(env, 'profile'));
    ok(plan(env, 'auth'));
    refused(plan(env, 'nope'));
    expect(treeDigest(env.project)).toBe(project);
    expect(treeDigest(env.registryRoot)).toBe(registry);
  });

  it('a directory the process cannot list makes its targets unreadable (refused), not an internal error', () => {
    if (process.getuid?.() === 0) return; // root can list anything
    const env = setup();
    mkdirSync(join(env.project, 'packages/modules'), { recursive: true });
    chmodSync(join(env.project, 'packages/modules'), 0o000);
    try {
      const r = refused(plan(env, 'auth'));
      expect(r.reasons.filter((x) => x.code === 'unsafe-target').map((x) => x.message)).toEqual([
        'packages/modules/auth/domain/user.ts could not be read',
        'packages/modules/auth/adapters/better-auth.ts could not be read',
        'packages/modules/auth/index.ts could not be read',
      ]);
    } finally {
      chmodSync(join(env.project, 'packages/modules'), 0o755);
    }
  });

  it('planning works on a project the process cannot write to', () => {
    const env = setup();
    const dirs = ['', 'apps', 'apps/api', 'apps/api/src', '.studio'];
    for (const d of dirs) chmodSync(join(env.project, d), 0o555);
    try {
      const p = ok(plan(env, 'auth'));
      expect(p.changes.length).toBe(4);
    } finally {
      for (const d of dirs) chmodSync(join(env.project, d), 0o755);
    }
  });
});
