// E32-05-AT02 (no modules: core only, exit 0), AT03 (edited module files: drift reported, files unchanged), test plan
// edge (outside a project: exit 2) and failure (broken lock: exit 5 with a diagnostic).
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CommandOutputSchema, type CommandOutput } from '../../src/contracts/output.ts';
import { ListDataSchema, type ListData } from '../../src/commands/list.ts';
import { expectGolden } from './golden.ts';
import { buildRegistry, installAuth, kata, makeProject, tempDir, treeDigest, writeFile } from './helpers.ts';

const registry = buildRegistry(tempDir('registry'));

async function listJson(cwd: string) {
  const r = await kata(['list', '--json'], { cwd, registry });
  const out = JSON.parse(r.stdout) as CommandOutput & { data: ListData };
  expect(CommandOutputSchema.safeParse(out).success).toBe(true);
  if (out.data !== undefined) expect(ListDataSchema.safeParse(out.data).success).toBe(true);
  return { ...r, out };
}

describe('kata list --json', () => {
  it('AT02: a project without modules lists core only, exit 0', async () => {
    const project = makeProject(tempDir('empty'));
    const before = treeDigest(project);
    const { code, stdout, stderr, out } = await listJson(project);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(out.data).toEqual({ lock: 'absent', modules: [{ kind: 'core', name: 'core', version: null }] });
    expectGolden('list-core-only.json', stdout);
    expect(treeDigest(project)).toBe(before);
  });

  it('finds the project root from a subdirectory', async () => {
    const project = makeProject(tempDir('subdir'));
    mkdirSync(join(project, 'apps', 'web'), { recursive: true });
    expect((await listJson(join(project, 'apps', 'web'))).code).toBe(0);
  });

  it('a clean install: the module with its version and no drift', async () => {
    const project = makeProject(tempDir('clean'));
    installAuth(project, registry.manifestSha256.auth!);
    const { code, out } = await listJson(project);
    expect(code).toBe(0);
    expect(out.diagnostics).toEqual([]);
    expect(out.data.modules).toMatchObject([
      { kind: 'core', version: '0.1.0' },
      { kind: 'module', name: 'auth', version: '1.0.0', recognized: true, drift: { state: 'clean', checkedFiles: 3, files: [], integrationEdits: 'not-checked' } },
    ]);
  });

  it('AT03: edited, deleted and symlinked module files are reported as drift (warning, exit 0) and nothing is changed', async () => {
    const project = makeProject(tempDir('drift'));
    installAuth(project, registry.manifestSha256.auth!);
    writeFile(project, 'packages/modules/auth/domain/user.ts', '// edited by the user\n');
    rmSync(join(project, 'packages/modules/auth/index.ts'));
    symlinkSync(join(project, 'package.json'), join(project, 'packages/modules/auth/index.ts'));
    writeFile(project, 'apps/api/src/composition.ts', '// composition root, edited\n');
    const before = treeDigest(project);
    const { code, stdout, out } = await listJson(project);
    expect(code).toBe(0);
    expect(out.status).toBe('ok');
    const auth = out.data.modules[1];
    expect(auth).toMatchObject({
      kind: 'module',
      drift: {
        state: 'drifted',
        files: [
          { path: 'packages/modules/auth/domain/user.ts', ownership: 'module', state: 'modified' },
          { path: 'packages/modules/auth/index.ts', ownership: 'module', state: 'not-a-regular-file' },
          { path: 'apps/api/src/composition.ts', ownership: 'shared', state: 'modified' },
        ],
      },
    });
    expect(out.diagnostics.map((d) => [d.ruleId, d.severity, d.sourcePath])).toEqual([
      ['kata/drift', 'warning', 'packages/modules/auth/domain/user.ts'],
      ['kata/drift', 'warning', 'packages/modules/auth/index.ts'],
      ['kata/drift', 'warning', 'apps/api/src/composition.ts'],
    ]);
    expectGolden('list-drift.json', stdout);
    expect(treeDigest(project)).toBe(before);
    rmSync(join(project, 'packages/modules/auth/domain/user.ts'));
    expect((await listJson(project)).out.data.modules[1]).toMatchObject({ drift: { files: [{ state: 'missing' }, {}, {}] } });
  });

  it('a module the bundled registry does not know is refused as incompatible (exit 2)', async () => {
    const project = makeProject(tempDir('unknown'));
    installAuth(project, 'f'.repeat(64));
    const { code, out } = await listJson(project);
    expect(code).toBe(2);
    expect(out.status).toBe('incompatible');
    expect(out.diagnostics).toMatchObject([{ ruleId: 'kata/unrecognized-module', severity: 'error' }]);
    expect(out.data.modules[1]).toMatchObject({ recognized: false });
  });

  it('edge: outside a kata project exits 2 (input error), even inside a Git repository', async () => {
    const outside = tempDir('outside');
    expect((await listJson(outside)).out).toMatchObject({ status: 'invalid-input', exitCode: 2, diagnostics: [{ ruleId: 'kata/not-a-project' }] });
    // A Git repository root stops the upward search: a project above it is not used.
    const parent = makeProject(tempDir('parent'));
    mkdirSync(join(parent, 'repo', '.git'), { recursive: true });
    expect((await listJson(join(parent, 'repo'))).code).toBe(2);
  });

  describe('failure: a broken lock exits 5 (recovery required) with a diagnostic and changes nothing', () => {
    const cases: [string, (project: string) => void, string][] = [
      ['not JSON', (p) => writeFile(p, '.studio/modules.lock.json', '{"schemaVersion": 1, "modules": ['), 'lock/unreadable'],
      ['not UTF-8', (p) => writeFile(p, '.studio/modules.lock.json', new Uint8Array([0xff, 0xfe, 0x7b, 0x7d])), 'lock/unreadable'],
      ['wrong schema', (p) => writeFile(p, '.studio/modules.lock.json', JSON.stringify({ schemaVersion: 1, coreVersion: 'x', modules: [{}] })), 'lock/invalid'],
      ['a directory', (p) => mkdirSync(join(p, '.studio', 'modules.lock.json'), { recursive: true }), 'lock/not-a-regular-file'],
      [
        'a symlink',
        (p) => {
          mkdirSync(join(p, '.studio'), { recursive: true });
          writeFileSync(join(p, 'elsewhere.json'), '{}');
          symlinkSync(join(p, 'elsewhere.json'), join(p, '.studio', 'modules.lock.json'));
        },
        'lock/not-a-regular-file',
      ],
      [
        'under a symlinked .studio',
        (p) => {
          writeFile(p, 'real/modules.lock.json', '{}');
          symlinkSync(join(p, 'real'), join(p, '.studio'));
        },
        'lock/not-a-regular-file',
      ],
    ];
    it.each(cases)('%s', async (_name, breakLock, ruleId) => {
      const project = makeProject(tempDir('broken'));
      breakLock(project);
      const before = treeDigest(project);
      const { code, out } = await listJson(project);
      expect(code).toBe(5);
      expect(out).toMatchObject({ status: 'recovery-required', recovery: [{ path: '.studio/modules.lock.json', state: 'foreign' }] });
      expect(out.diagnostics[0]).toMatchObject({ ruleId, severity: 'error', sourcePath: '.studio/modules.lock.json' });
      expect(out.data).toBeUndefined();
      expect(treeDigest(project)).toBe(before);
    });
  });

  it('prints a report without --json and the drift warnings on stderr', async () => {
    const project = makeProject(tempDir('human'));
    installAuth(project, registry.manifestSha256.auth!);
    writeFile(project, 'packages/modules/auth/domain/user.ts', '// edited\n');
    const r = await kata(['list'], { cwd: project, registry });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('core     0.1.0\nauth     1.0.0  installed #0 2026-12-10T03:04:05.678Z  drift in 1 of 3 file(s)\n');
    expect(r.stderr).toBe('warning kata/drift packages/modules/auth/domain/user.ts: auth: differs from the SHA-256 recorded at install\n');
  });

  it('refuses arguments it does not take with exit 2', async () => {
    const project = makeProject(tempDir('args'));
    expect((await listJson(project)).code).toBe(0);
    const r = await kata(['list', 'extra', '--json'], { cwd: project, registry });
    expect(r.code).toBe(2);
  });
});
