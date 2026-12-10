// The real executable (src/bin.ts, built to dist/bin.js) in a child process: exit codes, the stdout/stderr split,
// and AT04 against a copy of the package whose bundled registry was modified (no in-process override involved).
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CommandOutputSchema } from '../../src/contracts/output.ts';
import { makeProject, tempDir } from './helpers.ts';

const PACKAGE = fileURLToPath(new URL('../../', import.meta.url));
const REPO_NODE_MODULES = fileURLToPath(new URL('../../../../node_modules', import.meta.url));

function spawnKata(bin: string, argv: string[], cwd: string) {
  // `--conditions=source` resolves the workspace dependency @katastudio/module-engine to its TypeScript source (its
  // package.json "exports"), as src/bin.ts itself runs from source; the published package runs dist/ without it.
  const r = spawnSync(process.execPath, ['--conditions=source', bin, ...argv], { cwd, encoding: 'utf8', timeout: 30_000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('kata executable', () => {
  const bin = join(PACKAGE, 'src', 'bin.ts');

  it('package.json registers the bin "kata" at dist/bin.js, built from src/bin.ts', () => {
    const pkg = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as { bin: Record<string, string>; files: string[] };
    expect(pkg.bin).toEqual({ kata: './dist/bin.js' });
    expect(pkg.files).toContain('registry/');
    expect(pkg.files).toContain('core/');
    expect(readFileSync(bin, 'utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);
  });

  it('--help exits 0; list outside a project exits 2; list in a project without modules exits 0 with core only', () => {
    const outside = tempDir('bin-outside');
    expect(spawnKata(bin, ['--help'], outside)).toMatchObject({ code: 0, stderr: '' });
    const o = spawnKata(bin, ['list', '--json'], outside);
    expect(o.code).toBe(2);
    expect(o.stderr).toBe('');
    expect(CommandOutputSchema.safeParse(JSON.parse(o.stdout)).success).toBe(true);
    const project = makeProject(tempDir('bin-project'));
    const r = spawnKata(bin, ['list', '--json'], project);
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expect(JSON.parse(r.stdout)).toMatchObject({ status: 'ok', data: { lock: 'absent', modules: [{ kind: 'core', name: 'core' }] } });
  });

  it('search with the shipped registry: no module is available yet, the planned ones are listed as unavailable', () => {
    const r = spawnKata(bin, ['search', '--json'], tempDir('bin-search'));
    expect(r.code).toBe(0);
    const out = JSON.parse(r.stdout) as { data: { modules: { name: string; available: boolean }[] } };
    expect(out.data.modules.map((m) => [m.name, m.available])).toEqual([
      ['auth', false],
      ['python', false],
      ['storage', false],
      ['ai', false],
      ['billing', false],
      ['queue', false],
    ]);
  });

  it('init in an empty directory (E32-06): exit 0, one JSON document, the project is placed', () => {
    const dir = tempDir('bin-init');
    const r = spawnKata(bin, ['init', '--json', '--no-git'], dir);
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expect(CommandOutputSchema.parse(JSON.parse(r.stdout))).toMatchObject({ command: 'init', status: 'ok' });
    expect(readFileSync(join(dir, '.studio', 'core.json'), 'utf8')).toContain('"name": "core"');
  });

  it('AT04: a copy of the package with a modified registry/index.json exits 1 (internal error) for every command', () => {
    const copy = tempDir('bin-copy');
    cpSync(join(PACKAGE, 'src'), join(copy, 'src'), { recursive: true });
    cpSync(join(PACKAGE, 'registry'), join(copy, 'registry'), { recursive: true });
    cpSync(join(PACKAGE, 'package.json'), join(copy, 'package.json'));
    symlinkSync(REPO_NODE_MODULES, join(copy, 'node_modules'));
    const copiedBin = join(copy, 'src', 'bin.ts');
    const project = makeProject(tempDir('bin-tampered-project'));
    expect(spawnKata(copiedBin, ['list', '--json'], project).code).toBe(0);
    appendFileSync(join(copy, 'registry', 'index.json'), '\n');
    for (const argv of [['list', '--json'], ['search', '--json'], ['init', '--json']]) {
      const r = spawnKata(copiedBin, argv, project);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.stdout)).toMatchObject({ status: 'internal-error', diagnostics: [{ ruleId: 'kata/registry-integrity' }] });
    }
  });
});
