// E32-05 test plan (security): a canary secret and personal details never reach stdout or stderr. The canary is
// placed where a careless implementation would copy it: a lock input value, the content of a drifted file, a broken
// lock, an environment variable, an option value and the query. The absolute project path (which on a user's PC
// contains their account name) is never printed either.
import { describe, expect, it } from 'vitest';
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
