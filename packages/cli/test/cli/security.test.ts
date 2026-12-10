// E32-05 test plan (security): a canary secret and personal details never reach stdout or stderr. The canary is
// placed where a careless implementation would copy it: a lock input value, the content of a drifted file, a broken
// lock, an environment variable, an option value and the query. The absolute project path (which on a user's PC
// contains their account name) is never printed either.
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModuleLock } from '../../src/contracts/lock.ts';
import { CANARY } from '../helpers.ts';
import { buildRegistry, installAuth, kata, makeProject, tempDir, writeFile } from './helpers.ts';

const registry = buildRegistry(tempDir('registry'));

function expectClean(r: { stdout: string; stderr: string }, project: string) {
  for (const s of [r.stdout, r.stderr]) {
    expect(s).not.toContain(CANARY);
    expect(s).not.toContain(project);
  }
}

describe('no secret or personal detail in the output', () => {
  it('list with a canary in the lock inputs and in a drifted file', async () => {
    const project = makeProject(tempDir('canary'));
    const lock = installAuth(project, registry.manifestSha256.auth!);
    lock.modules[0]!.inputs = { provider: CANARY };
    writeFile(project, '.studio/modules.lock.json', JSON.stringify(lock));
    writeFile(project, 'packages/modules/auth/domain/user.ts', `export const key = '${CANARY}';\n`);
    process.env.KATA_TEST_CANARY = CANARY;
    try {
      for (const argv of [['list', '--json'], ['list']]) {
        const r = await kata(argv, { cwd: project, registry });
        expect(r.code).toBe(0);
        expectClean(r, project);
      }
    } finally {
      delete process.env.KATA_TEST_CANARY;
    }
  });

  it('a broken lock holding the canary: the diagnostic names the JSON path, not the value', async () => {
    const project = makeProject(tempDir('canary-lock'));
    writeFile(project, '.studio/modules.lock.json', JSON.stringify({ schemaVersion: 1, coreVersion: CANARY, modules: [], apiKey: CANARY }));
    for (const argv of [['list', '--json'], ['list']]) {
      const r = await kata(argv, { cwd: project, registry });
      expect(r.code).toBe(5);
      expectClean(r, project);
    }
    writeFile(project, '.studio/modules.lock.json', `{"x": "${CANARY}"`);
    expectClean(await kata(['list', '--json'], { cwd: project, registry }), project);
  });

  // Zod echoes rejected *keys* (`Unrecognized key: "<key>"`, record keys in the path), so the canary is also put
  // where a key goes, and into values that a refinement message could name (a provider's module name).
  const lockCases: Array<[string, (l: ModuleLock & Record<string, unknown>) => void]> = [
    ['unknown root key', (l) => (l[`${CANARY}_sk_live`] = 1)],
    ['unknown key in a module', (l) => ((l.modules[0] as unknown as Record<string, unknown>)[CANARY] = 'v')],
    ['invalid inputs key', (l) => (l.modules[0]!.inputs = { [`${CANARY}-sk`]: 'v' })],
    ['credential-like inputs key that matches the key pattern', (l) => (l.modules[0]!.inputs = { apiKeyKataCanary7f3a9c1e5b2d: 'v' })],
    ['inputs key with a bad value', (l) => (l.modules[0]!.inputs = { kataCanary7f3a9c1e5b2d: { nested: true } as unknown as string })],
    ['invalid npm dependency name', (l) => (l.modules[0]!.dependencies.npm = { [`${CANARY}!!`]: '1.0.0' })],
    ['npm dependency with a bad version', (l) => (l.modules[0]!.dependencies.npm = { [CANARY]: 'latest' })],
    ['provider named by the canary', (l) => l.modules[0]!.resolvedRequires.push({ capability: 'files', providedBy: CANARY })],
  ];
  const keyCanaries = [CANARY, 'apiKeyKataCanary7f3a9c1e5b2d', 'kataCanary7f3a9c1e5b2d'];

  for (const [name, mutate] of lockCases)
    it(`a lock with the canary as a key or named value is rejected without it: ${name}`, async () => {
      const project = makeProject(tempDir('canary-key'));
      const lock = installAuth(project, registry.manifestSha256.auth!) as ModuleLock & Record<string, unknown>;
      mutate(lock);
      writeFile(project, '.studio/modules.lock.json', JSON.stringify(lock));
      for (const argv of [['list', '--json'], ['list']]) {
        const r = await kata(argv, { cwd: project, registry });
        expect(r.code).toBe(5);
        expectClean(r, project);
        for (const k of keyCanaries) expect(r.stdout + r.stderr).not.toContain(k);
      }
      const doc = JSON.parse((await kata(['list', '--json'], { cwd: project, registry })).stdout) as { diagnostics: Array<{ ruleId: string; message: string }> };
      expect(doc.diagnostics.some((d) => d.ruleId === 'lock/invalid')).toBe(true);
    });

  it('an option value or query carrying the canary is not echoed', async () => {
    const project = makeProject(tempDir('canary-args'));
    for (const argv of [
      ['list', `--token=${CANARY}`, '--json'],
      ['list', '--token', CANARY],
      ['search', `${CANARY}!`, '--json'],
      [`${CANARY}`, '--json'],
    ]) {
      const r = await kata(argv, { cwd: project, registry });
      expect(r.code).toBe(2);
      expectClean(r, project);
    }
  });

  it('with --json, stdout is exactly one JSON document and stderr is empty on success', async () => {
    const project = makeProject(tempDir('json-only'));
    for (const argv of [['list', '--json'], ['search', '--json'], ['--json', 'search', 'auth']]) {
      const r = await kata(argv, { cwd: project, registry });
      expect(r.stderr).toBe('');
      expect(() => JSON.parse(r.stdout) as unknown).not.toThrow();
      expect(r.stdout.trimEnd().split('\n')[0]).toBe('{');
      expect(r.stdout.endsWith('}\n')).toBe(true);
    }
  });
});

// Review of E32-05: `kata list` / `kata search` read the revision with `git status`, and a project received with its
// `.git` brings its own config. A clean/smudge/process filter (or fsmonitor) set there must not run.
const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;

describe.skipIf(!hasGit)('read-only commands run no program from the repository config', () => {
  it('a repository-local filter and fsmonitor do not run', async () => {
    const project = makeProject(tempDir('git-filter'));
    const git = (...args: string[]) => {
      const r = spawnSync('git', args, { cwd: project, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } });
      expect(r.status, r.stderr).toBe(0);
      return r.stdout;
    };
    git('init', '-q');
    writeFile(project, 'a.txt', 'hello\n');
    writeFile(project, '.gitattributes', 'a.txt filter=p.w=n\n');
    git('add', '.');
    git('-c', 'user.name=kata-test', '-c', 'user.email=kata-test@example.invalid', 'commit', '-qm', 'init');
    const marker = (n: string) => join(project, `PWNED-${n}`);
    appendFileSync(
      join(project, '.git', 'config'),
      [
        '[filter "p.w=n"]',
        `\tclean = "touch '${marker('clean')}'; cat"`,
        `\tsmudge = "touch '${marker('smudge')}'; cat"`,
        `\tprocess = "touch '${marker('process')}'"`,
        '\trequired = true',
        '[core]',
        `\tfsmonitor = "touch '${marker('fsmonitor')}'; true"`,
        '',
      ].join('\n'),
    );
    // A hook Git runs when it rewrites the index (status may refresh it); kata takes no optional locks, so none runs.
    writeFile(project, '.git/hooks/post-index-change', `#!/bin/sh\ntouch '${marker('hook')}'\n`);
    chmodSync(join(project, '.git', 'hooks', 'post-index-change'), 0o755);
    for (const argv of [['list', '--json'], ['search', '--json'], ['list']]) {
      // A changed mtime makes Git look at the content, which is when a filter would run.
      utimesSync(join(project, 'a.txt'), new Date(2020, 0, 1), new Date(2020, 0, 1));
      const r = await kata(argv, { cwd: project, registry });
      expect(r.code).toBe(0);
      for (const n of ['clean', 'smudge', 'process', 'fsmonitor', 'hook']) expect(existsSync(marker(n)), n).toBe(false);
      if (argv.includes('--json')) {
        const doc = JSON.parse(r.stdout) as { revision: { base: string | null; dirty: boolean | null } };
        expect(doc.revision.base).toMatch(/^[0-9a-f]{40,64}$/);
        expect(typeof doc.revision.dirty).toBe('boolean');
      }
    }
    // The fixture really runs a program when Git is used without kata's guard (otherwise the test proves nothing).
    utimesSync(join(project, 'a.txt'), new Date(2019, 0, 1), new Date(2019, 0, 1));
    spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], { cwd: project, encoding: 'utf8' });
    expect(['clean', 'process', 'fsmonitor'].some((n) => existsSync(marker(n)))).toBe(true);
  });
});
