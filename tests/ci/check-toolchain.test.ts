import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineDeclarationProblems, ENGINE_SPEC, TSC7_ENTRY, tscCommand, tscInvocationProblems } from '../../scripts/ci/toolchain.ts';
import { listSeparateProjects, listWorkspaces, readManifest } from '../../scripts/ci/workspaces.ts';

const repoRoot = process.cwd();
const WS = 'node ../../node_modules/@typescript/native/bin/tsc';

describe('tsc invocations (TypeScript 7 by path, never through node_modules/.bin)', () => {
  it('builds the command from the package to its npm project root', () => {
    expect(tscCommand('.', '.')).toBe('node node_modules/@typescript/native/bin/tsc');
    expect(tscCommand('.', 'packages/cli')).toBe(WS);
    expect(tscCommand('packages/starter', 'packages/starter')).toBe('node node_modules/@typescript/native/bin/tsc');
  });

  it('accepts the exact command with arguments, in chains, and scripts without tsc', () => {
    expect(
      tscInvocationProblems(
        {
          typecheck: `${WS} -p tsconfig.json`,
          build: `${WS} -p ../a/tsconfig.build.json && ${WS} -p tsconfig.build.json`,
          lint: 'eslint . --max-warnings 0',
          old: 'node node_modules/typescript/bin/tsc6 -p x',
        },
        WS,
        'p',
      ),
    ).toEqual([]);
  });

  const rejected: [string, string][] = [
    ['bare', 'tsc -p tsconfig.json'],
    ['bare after another command', 'eslint . && tsc -p tsconfig.json'],
    ['bare without arguments', 'tsc'],
    ['npx', 'npx tsc -p tsconfig.json'],
    ['npm exec', 'npm exec tsc -- -p tsconfig.json'],
    ['.bin path', '../../node_modules/.bin/tsc -p tsconfig.json'],
    ['env prefix', 'cross-env NODE_ENV=x tsc -p tsconfig.json'],
    ['the analyzer engine', 'node ../../node_modules/ts6/bin/tsc -p tsconfig.json'],
    ['wrong depth', 'node node_modules/@typescript/native/bin/tsc -p tsconfig.json'],
    ['TS7 entry run directly (shebang, not portable)', '../../node_modules/@typescript/native/bin/tsc -p tsconfig.json'],
    ['windows shim', 'tsc.cmd -p tsconfig.json'],
    ['after a pipe', 'echo x | tsc'],
    ['quoted', 'node "../../node_modules/.bin/tsc"'],
  ];
  for (const [label, script] of rejected)
    it(`rejects ${label}: ${script}`, () => {
      const problems = tscInvocationProblems({ typecheck: script }, WS, 'packages/x/package.json');
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('packages/x/package.json script "typecheck"');
    });

  it('every script of the root, each workspace and each separate project (packages/starter) complies', () => {
    const problems = tscInvocationProblems(readManifest(join(repoRoot, 'package.json')).scripts, tscCommand('.', '.'), 'package.json');
    const workspaces = listWorkspaces(repoRoot);
    for (const w of workspaces) problems.push(...tscInvocationProblems(w.manifest.scripts, tscCommand('.', w.dir), w.dir));
    const separate = listSeparateProjects(repoRoot);
    expect(separate.map((p) => p.dir)).toContain('packages/starter');
    for (const p of separate) problems.push(...tscInvocationProblems(p.manifest.scripts, tscCommand(p.dir, p.dir), p.dir));
    expect(problems).toEqual([]);
    // the check is not vacuous: the workspaces and the starter do run tsc
    const runsTsc = [...workspaces, ...separate].filter((w) => Object.values(w.manifest.scripts ?? {}).some((s) => s.includes(TSC7_ENTRY)));
    expect(runsTsc.length).toBeGreaterThanOrEqual(workspaces.length);
  });

  it('the TS7 entry each project uses is a direct devDependency of that project (so npm places it at its root)', () => {
    for (const dir of ['.', ...listSeparateProjects(repoRoot).map((p) => p.dir)]) {
      const m = readManifest(join(repoRoot, dir, 'package.json'));
      expect(m.devDependencies?.['@typescript/native'], dir).toMatch(/^npm:typescript@7\.\d+\.\d+$/);
    }
  });

  it('the root TS7 entry is TypeScript 7 even when node_modules/.bin/tsc points elsewhere', () => {
    const entry = join(repoRoot, TSC7_ENTRY);
    if (!existsSync(entry)) return; // not installed (the check:toolchain step runs it after npm ci)
    expect(readFileSync(entry, 'utf8')).toMatch(/^#!\/usr\/bin\/env node\n/);
    const pkg = createRequire(join(repoRoot, 'package.json'))('@typescript/native/package.json') as { name: string; version: string };
    expect(pkg.name).toBe('typescript');
    expect(pkg.version).toMatch(/^7\./);
  });
});

describe('the Analyzer engine declaration (ADR-052)', () => {
  it('accepts the analyzer manifest', () => {
    const m = readManifest(join(repoRoot, 'packages/analyzer-ts/package.json'));
    expect(m.dependencies?.ts6).toBe(ENGINE_SPEC);
    expect(engineDeclarationProblems(m, 'analyzer')).toEqual([]);
  });

  it('ignores packages that do not declare the engine', () => {
    expect(engineDeclarationProblems({ devDependencies: { typescript: 'npm:@typescript/typescript6@6.0.2' } }, 'root')).toEqual([]);
  });

  const bad: [string, Parameters<typeof engineDeclarationProblems>[0]][] = [
    ['a range', { dependencies: { ts6: 'npm:typescript@^6.0.3' } }],
    ['another version', { dependencies: { ts6: 'npm:typescript@6.0.2' } }],
    ['the typescript6 wrapper', { dependencies: { ts6: 'npm:@typescript/typescript6@6.0.2' } }],
    ['a dev dependency', { devDependencies: { ts6: ENGINE_SPEC } }],
    ['also as typescript', { dependencies: { ts6: ENGINE_SPEC, typescript: '6.0.3' } }],
    ['also as @typescript/typescript6', { dependencies: { ts6: ENGINE_SPEC }, devDependencies: { '@typescript/typescript6': '6.0.2' } }],
  ];
  for (const [label, manifest] of bad)
    it(`rejects ${label}`, () => {
      expect(engineDeclarationProblems(manifest, 'x').length).toBeGreaterThan(0);
    });
});
