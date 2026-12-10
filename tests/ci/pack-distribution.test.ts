// Tests for scripts/pack-distribution.mjs (E32-13, ADR-053), run as a CLI on a synthetic repository so that they need
// neither the built dist/ of the real packages nor the network. The install verification against the real packages
// (E32-13-AT01, AT02, AT04: npm ci outside the monorepo) runs in CI's `distribution` job.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'pack-distribution.mjs');
const MIT = readFileSync(join(ROOT, 'LICENSE-MIT'), 'utf8');
// built at runtime so that this file itself never contains the markers the checks look for
const CANARY = ['KATA', 'CANARY', 'abc123'].join('_');
const EMAIL = ['someone', 'example.org'].join('@');

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

interface Manifest { packages: { file: string; name: string; sha256: string; integrity: string; bundled: unknown[] }[]; notYetPresent: string[] }
interface CheckResult { ok: boolean; errors: string[] }

function repo(overrides: Record<string, string | object> = {}): string {
  const root = tmpRepo({
    'package.json': { name: 'synthetic', private: true },
    'LICENSE-MIT': MIT,
    'LICENSING.md': [
      '# ライセンス構成', '', '## パス別の区分', '', '| 区分 | ライセンス | パス |', '|---|---|---|',
      '| Studio本体 | PolyForm Noncommercial 1.0.0 | `packages/studio` |',
      '| 生成アプリが依存するもの | MIT | `packages/tool`、`packages/lib`、`packages/not-yet` |', '',
    ].join('\n'),
    'packages/studio/package.json': { name: '@x/studio', version: '0.0.0', private: true, license: 'PolyForm-Noncommercial-1.0.0' },
    'packages/lib/package.json': { name: '@x/lib', version: '0.0.0', private: true, license: 'MIT', type: 'module', files: ['dist/', 'LICENSE'], exports: { '.': { source: './src/index.ts', default: './dist/index.js' } }, scripts: { build: 'tsc' }, devDependencies: { vitest: '1.0.0' } },
    'packages/lib/LICENSE': MIT,
    'packages/lib/dist/index.js': 'export const lib = 1;\n',
    'packages/tool/package.json': { name: '@x/tool', version: '0.0.0', private: true, license: 'MIT', type: 'module', bin: { tool: './dist/bin.js' }, files: ['dist/', 'LICENSE'], dependencies: { '@x/lib': '0.0.0' } },
    'packages/tool/LICENSE': MIT,
    'packages/tool/dist/bin.js': '#!/usr/bin/env node\nconsole.log("tool");\n',
    ...overrides,
  });
  roots.push(root);
  return root;
}

function cli(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

function pack(root: string, out = join(root, 'out')) {
  const r = cli(['pack', '--root', root, '--out', out]);
  return { ...r, out };
}

function check(root: string, out: string): { status: number | null; result: CheckResult } {
  const r = cli(['check', out, '--root', root]);
  return { status: r.status, result: JSON.parse(r.stdout) as CheckResult };
}

const manifestOf = (out: string) => JSON.parse(readFileSync(join(out, 'distribution-manifest.json'), 'utf8')) as Manifest;

describe('pack', () => {
  it('packs the MIT "生成アプリが依存するもの" packages and records sha256 and sha512 (Test Plan: normal)', () => {
    const root = repo();
    const { status, stderr, out } = pack(root);
    expect(status, stderr).toBe(0);
    const m = manifestOf(out);
    expect(m.packages.map((p) => p.name).sort()).toEqual(['@x/lib', '@x/tool']);
    expect(m.notYetPresent).toEqual(['packages/not-yet']);
    const sums = readFileSync(join(out, 'SHA256SUMS'), 'utf8');
    for (const p of m.packages) {
      const buf = readFileSync(join(out, p.file));
      expect(p.sha256).toBe(createHash('sha256').update(buf).digest('hex'));
      expect(p.integrity).toBe(`sha512-${createHash('sha512').update(buf).digest('base64')}`);
      expect(sums).toContain(`${p.sha256}  ${p.file}\n`);
    }
    expect(check(root, out).result).toEqual(expect.objectContaining({ ok: true, errors: [] }));
  });

  it('is reproducible: packing twice gives the same sha256', () => {
    const root = repo();
    const a = pack(root, join(root, 'a'));
    const b = pack(root, join(root, 'b'));
    expect(a.status).toBe(0);
    expect(readFileSync(join(a.out, 'SHA256SUMS'), 'utf8')).toBe(readFileSync(join(b.out, 'SHA256SUMS'), 'utf8'));
  });

  it('strips build scripts, devDependencies and the source export condition, and keeps the package private', () => {
    const root = repo();
    const { out } = pack(root);
    const x = join(root, 'x');
    spawnSync('mkdir', ['-p', x]);
    spawnSync('tar', ['-xzf', join(out, 'x-lib-0.0.0.tgz'), '-C', x, '--strip-components=1']);
    const m = JSON.parse(readFileSync(join(x, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(m.scripts).toBeUndefined();
    expect(m.devDependencies).toBeUndefined();
    expect(m.private).toBe(true);
    expect(m.exports).toEqual({ '.': { default: './dist/index.js' } });
    expect(readFileSync(join(x, 'LICENSE'), 'utf8')).toBe(MIT);
  });

  it('refuses a package whose LICENSE is not the full MIT text of LICENSE-MIT', () => {
    const root = repo({ 'packages/lib/LICENSE': 'MIT\n' });
    const r = pack(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('packages/lib/LICENSE differs from LICENSE-MIT');
  });

  it('refuses a package that was not built', () => {
    const root = repo();
    rmSync(join(root, 'packages/tool/dist'), { recursive: true });
    const r = pack(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('run `npm run build` first');
  });
});

describe('check (E32-13-AT03, Test Plan: failure, security)', () => {
  it('fails when a listed tarball is missing (an explicit error, not a skip)', () => {
    const root = repo();
    const { out } = pack(root);
    rmSync(join(out, manifestOf(out).packages[0]!.file));
    const c = check(root, out);
    expect(c.status).toBe(1);
    expect(c.result.errors.join('\n')).toMatch(/missing \(listed in distribution-manifest\.json\)/);
  });

  it('fails when a tarball differs from its recorded sha256', () => {
    const root = repo();
    const { out } = pack(root);
    appendFileSync(join(out, manifestOf(out).packages[0]!.file), 'x');
    expect(check(root, out).result.errors.join('\n')).toContain('sha256 differs');
  });

  it('fails without a manifest, and for a tarball the manifest does not list', () => {
    const root = repo();
    const { out } = pack(root);
    writeFileSync(join(out, 'stray-0.0.0.tgz'), 'x');
    expect(check(root, out).result.errors.join('\n')).toContain('stray-0.0.0.tgz: tarball not listed');
    rmSync(join(out, 'distribution-manifest.json'));
    const c = check(root, out);
    expect(c.status).toBe(1);
    expect(c.result.errors).toEqual([expect.stringContaining('distribution-manifest.json is missing')]);
  });

  it('fails for a dependency on a PolyForm Noncommercial package', () => {
    const root = repo({
      'packages/tool/package.json': { name: '@x/tool', version: '0.0.0', private: true, license: 'MIT', files: ['dist/', 'LICENSE'], dependencies: { '@x/studio': '0.0.0' } },
    });
    const { out } = pack(root);
    expect(check(root, out).result.errors.join('\n')).toContain('depends on the PolyForm Noncommercial package @x/studio');
  });

  it.each([
    ['PolyForm text', 'PolyForm Noncommercial License 1.0.0', /contains \/PolyForm\/i/],
    ['a canary', `const token = "${CANARY}";`, /secret rule "canary marker"/],
    ['an e-mail address', `// contact ${EMAIL}`, /contains an e-mail address/],
    ['an Astryx import', "import '@astryxdesign/core';", /astryxdesign/],
  ])('fails when a distributed file contains %s, without printing the matched text', (_label, line, re) => {
    const root = repo({ 'packages/lib/dist/index.js': `${line}\nexport const lib = 1;\n` });
    const { out } = pack(root);
    const c = check(root, out);
    expect(c.status).toBe(1);
    const text = c.result.errors.join('\n');
    expect(text).toMatch(re);
    expect(text).not.toContain(CANARY);
    expect(text).not.toContain(EMAIL);
  });

  it('fails for a font file named Figtree (ADR-032)', () => {
    const root = repo({ 'packages/lib/dist/Figtree-Regular.woff2': 'font' });
    const { out } = pack(root);
    expect(check(root, out).result.errors.join('\n')).toContain('forbidden file dist/Figtree-Regular.woff2');
  });
});

describe('check-lock (ADR-053 (3): KataStudio packages only from vendor/)', () => {
  const V = 'file:vendor/katastudio';
  const I = 'sha512-AAAA';
  function app(pkg: object, packages: Record<string, object>) {
    const root = tmpRepo({ 'package.json': pkg, 'package-lock.json': { name: 'app', lockfileVersion: 3, requires: true, packages: { '': pkg, ...packages } } });
    roots.push(root);
    return root;
  }
  function checkLock(dir: string, extra: string[] = []): { status: number | null; result: CheckResult } {
    const r = cli(['check-lock', dir, ...extra]);
    return { status: r.status, result: JSON.parse(r.stdout || '{}') as CheckResult };
  }
  const wired = { name: 'app', devDependencies: { '@katastudio/cli': `${V}/katastudio-cli-0.0.0.tgz`, '@katastudio/module-engine': `${V}/katastudio-module-engine-0.0.0.tgz` } };
  const vendored = {
    'node_modules/@katastudio/cli': { version: '0.0.0', resolved: `${V}/katastudio-cli-0.0.0.tgz`, integrity: I, dev: true },
    'node_modules/@katastudio/module-engine': { version: '0.0.0', resolved: `${V}/katastudio-module-engine-0.0.0.tgz`, integrity: I, dev: true },
  };

  it('accepts an app whose every KataStudio package is a direct file:vendor dependency locked to its tarball', () => {
    const c = checkLock(app(wired, vendored));
    expect(c.status).toBe(0);
    expect(c.result.errors).toEqual([]);
  });

  it('rejects a KataStudio package locked to a registry even when overrides name it (the measured failure of overrides)', () => {
    const pkg = { name: 'app', devDependencies: { '@katastudio/cli': `${V}/katastudio-cli-0.0.0.tgz` }, overrides: { '@katastudio/cli': '$@katastudio/cli', '@katastudio/module-engine': '$@katastudio/module-engine' } };
    const c = checkLock(app(pkg, { ...vendored, 'node_modules/@katastudio/module-engine': { version: '0.0.0', resolved: 'http://127.0.0.1:1/evil.tgz', integrity: I } }));
    expect(c.status).toBe(1);
    expect(c.result.errors).toEqual([expect.stringMatching(/node_modules\/@katastudio\/module-engine: locked to http:\/\/127\.0\.0\.1:1\/evil\.tgz, not file:vendor/)]);
  });

  it('rejects a vendored KataStudio package that is not a direct dependency, a nested registry copy, an alias, a link and a registry spec', () => {
    const pkg = { name: 'app', dependencies: { me: 'npm:@katastudio/module-engine@0.0.0', '@katastudio/graph-contract': '0.0.0' }, devDependencies: { '@katastudio/cli': `${V}/katastudio-cli-0.0.0.tgz` } };
    const c = checkLock(app(pkg, {
      'node_modules/@katastudio/cli': vendored['node_modules/@katastudio/cli'],
      'node_modules/@katastudio/module-engine': vendored['node_modules/@katastudio/module-engine'],
      'node_modules/@katastudio/cli/node_modules/@katastudio/analyzer-core': { version: '0.0.0', resolved: 'https://registry.npmjs.org/@katastudio/analyzer-core/-/analyzer-core-0.0.0.tgz', integrity: I },
      'node_modules/me': { name: '@katastudio/module-engine', version: '0.0.0', resolved: 'https://registry.npmjs.org/@katastudio/module-engine/-/module-engine-0.0.0.tgz', integrity: I },
      'node_modules/@katastudio/graph-contract': { resolved: '../graph-contract', link: true },
    }));
    expect(c.status).toBe(1);
    const text = c.result.errors.join('\n');
    expect(text).toContain('package.json dependencies.me: "npm:@katastudio/module-engine@0.0.0" is not a file:vendor/katastudio/*.tgz dependency');
    expect(text).toContain('package.json dependencies.@katastudio/graph-contract: "0.0.0" is not a file:vendor');
    expect(text).toContain('node_modules/@katastudio/module-engine: @katastudio/module-engine is not a direct dependency');
    expect(text).toContain('node_modules/@katastudio/cli/node_modules/@katastudio/analyzer-core: locked to https://registry.npmjs.org/');
    expect(text).toContain('node_modules/me: locked to https://registry.npmjs.org/');
    expect(text).toContain('node_modules/@katastudio/graph-contract: a link to ../graph-contract');
  });

  it('with --dist, compares the locked integrity with the distribution manifest and also checks unscoped manifest names', () => {
    const root = repo();
    const { out } = pack(root);
    const m = manifestOf(out);
    const tool = m.packages.find((p) => p.name === '@x/tool')!;
    const pkg = { name: 'app', devDependencies: { '@x/tool': `${V}/${tool.file}` } };
    const ok = app(pkg, { 'node_modules/@x/tool': { version: '0.0.0', resolved: `${V}/${tool.file}`, integrity: tool.integrity }, 'node_modules/@x/lib': { version: '0.0.0', resolved: 'https://registry.npmjs.org/@x/lib/-/lib-0.0.0.tgz', integrity: I } });
    const c = checkLock(ok, ['--dist', out]);
    expect(c.status).toBe(1);
    expect(c.result.errors).toEqual([expect.stringContaining('node_modules/@x/lib: locked to https://registry.npmjs.org/')]);
    const bad = app(pkg, { 'node_modules/@x/tool': { version: '0.0.0', resolved: `${V}/${tool.file}`, integrity: I } });
    expect(checkLock(bad, ['--dist', out]).result.errors).toEqual([expect.stringContaining('integrity differs from distribution-manifest.json')]);
  });

  it('fails explicitly without a lockfile, and without an app directory', () => {
    const root = tmpRepo({ 'package.json': wired });
    roots.push(root);
    const r = cli(['check-lock', root]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the app has no lockfile');
    expect(cli(['check-lock']).status).toBe(1);
  });
});

describe('verify commands', () => {
  it.each(['verify-app', 'verify-starter', 'verify-scope'])('%s fails explicitly when the distribution is missing', (cmd) => {
    const root = repo();
    const r = cli([cmd, join(root, 'nothing-here')]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('distribution-manifest.json not found');
  });

  it('verify-app fails explicitly when a listed tarball is missing', () => {
    const root = repo();
    const { out } = pack(root);
    rmSync(join(out, manifestOf(out).packages[0]!.file));
    const r = cli(['verify-app', out]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/is listed in distribution-manifest\.json but missing/);
    expect(existsSync(out)).toBe(true);
  });

  it('rejects an unknown command and option', () => {
    expect(cli(['publish']).status).toBe(2);
    expect(cli(['pack', '--registry', 'x']).status).toBe(1);
  });
});
