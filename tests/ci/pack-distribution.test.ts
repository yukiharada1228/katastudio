// Tests for scripts/pack-distribution.mjs (E32-13, ADR-053), run as a CLI on a synthetic repository so that they need
// neither the built dist/ of the real packages nor the network. The install verification against the real packages
// (E32-13-AT01, AT02, AT04: npm ci outside the monorepo) runs in CI's `distribution` job.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'pack-distribution.mjs');
const MIT = readFileSync(join(ROOT, 'LICENSE-MIT'), 'utf8');
// built at runtime so that this file itself never contains the markers the checks look for
const CANARY = ['KATA', 'CANARY', 'abc123'].join('_');
const EMAIL = ['someone', 'example.org'].join('@');
const META_HEADER = ['Copyright', '(c)', 'Meta', 'Platforms,', 'Inc.', 'and', 'affiliates.'].join(' ');
const META_HEADER_YEAR = ['Copyright', '(c)', '2026', 'Meta', 'Platforms,', 'Inc.'].join(' ');
/** The repository's own PolyForm Noncommercial LICENSE (the root LICENSE). */
const POLYFORM = readFileSync(join(ROOT, 'LICENSE'), 'utf8');
/** A source file of the synthetic PolyForm package (packages/studio), long enough to be fingerprinted. */
const STUDIO_UI = `${'// studio-ui: the Studio shell, PolyForm Noncommercial (synthetic fixture)\n'}export function StudioShell() {\n  return ['graph', 'editor', 'terminal'].map((pane) => pane.toUpperCase()).join(' | ');\n}\n`;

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
    'packages/studio/src/ui.tsx': STUDIO_UI,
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

/** A starter snapshot in the shape of packages/cli/core/core-template.json (E32-06). */
function snapshot(files: Record<string, string>): string {
  return JSON.stringify({
    schemaVersion: 1, name: 'core', version: '0.0.0', source: { package: 'kata-starter', path: 'packages/starter', treeSha256: '0'.repeat(64) },
    files: Object.entries(files).map(([path, text]) => ({ path, sha256: createHash('sha256').update(text).digest('hex'), text })),
  }, null, 2);
}

/** Adds files to a packed tarball after npm pack and re-records its sha256, so that only the content checks can catch them. */
function inject(root: string, out: string, file: string, files: Record<string, string>): void {
  const x = mkdtempSync(join(root, 'E39-02-dist-inject-'));
  const pkg = join(x, 'package');
  mkdirSync(pkg);
  expect(spawnSync('tar', ['-xzf', join(out, file), '-C', pkg, '--strip-components=1']).status).toBe(0);
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(pkg, rel)), { recursive: true });
    writeFileSync(join(pkg, rel), body);
  }
  expect(spawnSync('tar', ['-czf', join(out, file), '-C', x, 'package']).status).toBe(0);
  const m = manifestOf(out);
  const entry = m.packages.find((p) => p.file === file)!;
  const before = entry.sha256;
  entry.sha256 = createHash('sha256').update(readFileSync(join(out, file))).digest('hex');
  writeFileSync(join(out, 'distribution-manifest.json'), JSON.stringify(m, null, 2));
  const sums = readFileSync(join(out, 'SHA256SUMS'), 'utf8').replace(`${before}  ${file}`, `${entry.sha256}  ${file}`);
  writeFileSync(join(out, 'SHA256SUMS'), sums);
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
    ['a PolyForm license title', 'PolyForm Noncommercial License 1.0.0', /a PolyForm license title/],
    ['a canary', `const token = "${CANARY}";`, /secret rule "canary marker"/],
    ['an e-mail address', `// contact ${EMAIL}`, /contains an e-mail address/],
    ['Meta\'s copyright header', `// ${META_HEADER}`, /Meta's copyright header/],
    ['Meta\'s copyright header with a year', `/* ${META_HEADER_YEAR} */`, /Meta's copyright header/],
    ['the Astryx theme build banner', ` * @generated by \`${['astryx', 'theme', 'build'].join(' ')}\` — do not edit manually.`, /Astryx theme build output/],
    ['the StyleX runtime', `throw new Error(\`Unexpected 'stylex.\${name}' call at runtime. ${['Styles', 'must', 'be', 'compiled', 'by'].join(' ')} '@stylexjs/babel-plugin'.\`);`, /the StyleX runtime/],
    ['the StyleX style injector', `      element.setAttribute('${['data', 'stylex'].join('-')}', 'true');`, /the StyleX style injector/],
    ['the minified StyleX style injector', `e.setAttribute("${['data', 'stylex'].join('-')}","true")`, /the StyleX style injector/],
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
    expect(check(root, out).result.errors.join('\n')).toContain('forbidden file dist/Figtree-Regular.woff2: a Figtree font file');
  });

  it('fails for a renamed font file whose name table says Figtree (by its magic bytes)', () => {
    const utf16be = [...'Figtree'].map((c) => `\0${c}`).join('');
    const root = repo({ 'packages/lib/dist/brand.bin': `\0\x01\0\0${'\0'.repeat(12)}${utf16be}` });
    const { out } = pack(root);
    expect(check(root, out).result.errors.join('\n')).toContain('forbidden file dist/brand.bin: a Figtree font file');
  });

  it.each([
    ['an Astryx package file', 'node_modules/@astryxdesign/core/dist/index.js', 'export const x = 1;\n', 'an Astryx package file'],
    ['a StyleX package file', 'node_modules/@stylexjs/stylex/lib/es/stylex.mjs', 'export const x = 1;\n', 'a StyleX package file'],
    ['a Figtree font package file', 'node_modules/@fontsource/figtree/index.css', '/* font */\n', 'a Figtree font package file'],
    ['a PolyForm package file', 'node_modules/@x/studio/dist/index.js', 'export const x = 1;\n', 'a file of the PolyForm Noncommercial package @x/studio'],
  ])('fails when the tarball contains %s (even one that slipped in after npm pack)', (_label, rel, body, why) => {
    const root = repo();
    const { out } = pack(root);
    inject(root, out, 'x-lib-0.0.0.tgz', { [rel]: body });
    const c = check(root, out);
    expect(c.status).toBe(1);
    expect(c.result.errors.join('\n')).toContain(`x-lib-0.0.0.tgz: forbidden file ${rel}: ${why}`);
  });

  it('fails for a PolyForm LICENSE text, with or without its title', () => {
    const body = POLYFORM.split('\n').filter((l) => !/PolyForm/i.test(l)).join('\n');
    const root = repo({ 'packages/lib/dist/LICENSE.txt': POLYFORM, 'packages/lib/dist/NOTICE.txt': body });
    const { out } = pack(root);
    const text = check(root, out).result.errors.join('\n');
    expect(text).toContain('forbidden file dist/LICENSE.txt: a PolyForm license title');
    expect(text).toContain('forbidden file dist/LICENSE.txt: a PolyForm license URL');
    expect(text).toContain('forbidden file dist/NOTICE.txt: PolyForm license text');
  });

  it('fails for a "Required Notice:" line', () => {
    const root = repo({ 'packages/lib/dist/NOTICE': `${['Required', 'Notice:'].join(' ')} Copyright (c) 2026 Someone\n` });
    const { out } = pack(root);
    expect(check(root, out).result.errors.join('\n')).toContain('forbidden file dist/NOTICE: a PolyForm "Required Notice:" line');
  });

  it('fails for a copy of a PolyForm package file (by content sha256, under any name) and a PolyForm manifest', () => {
    const root = repo({
      'packages/lib/dist/vendor/ui.js': STUDIO_UI,
      'packages/lib/dist/vendor/package.json': { name: '@x/studio', version: '0.0.0', license: 'PolyForm-Noncommercial-1.0.0' },
    });
    const { out } = pack(root);
    const text = check(root, out).result.errors.join('\n');
    expect(text).toContain('forbidden file dist/vendor/ui.js: a copy of the PolyForm Noncommercial file packages/studio/src/ui.tsx');
    expect(text).toContain('forbidden file dist/vendor/package.json: a package.json with a PolyForm license');
    expect(text).toContain('forbidden file dist/vendor/package.json: the manifest of the PolyForm Noncommercial package @x/studio');
  });

  it('fails for forbidden material embedded in a starter snapshot (core-template.json)', () => {
    const root = repo({
      'packages/lib/dist/core-template.json': snapshot({
        'LICENSE': POLYFORM,
        'apps/web/src/ui/vendor.js': STUDIO_UI,
        'node_modules/@astryxdesign/core/dist/index.js': 'export {};\n',
        'apps/web/public/fonts/Figtree.woff2': 'wOF2',
        'apps/web/src/vendor/stylex.js': `// ${META_HEADER}\n`,
      }),
    });
    const { out } = pack(root);
    const text = check(root, out).result.errors.join('\n');
    const at = 'forbidden file dist/core-template.json >';
    expect(text).toContain(`${at} LICENSE: a PolyForm license title`);
    expect(text).toContain(`${at} apps/web/src/ui/vendor.js: a copy of the PolyForm Noncommercial file packages/studio/src/ui.tsx`);
    expect(text).toContain(`${at} node_modules/@astryxdesign/core/dist/index.js: an Astryx package file`);
    expect(text).toContain(`${at} apps/web/public/fonts/Figtree.woff2: a Figtree font file`);
    expect(text).toContain(`${at} apps/web/src/vendor/stylex.js: Meta's copyright header`);
  });

  it('passes a starter snapshot that names Astryx, StyleX and Figtree as registry dependencies (ADR-032 DEC (11))', () => {
    const root = repo({
      'packages/lib/dist/core-template.json': snapshot({
        'package.json': JSON.stringify({ name: 'app', license: 'MIT', dependencies: { '@astryxdesign/core': '0.7.20', '@astryxdesign/theme-neutral': '0.7.20', '@stylexjs/stylex': '0.19.2' } }, null, 2),
        'package-lock.json': JSON.stringify({ packages: { 'node_modules/@astryxdesign/core': { version: '0.7.20', resolved: 'https://registry.npmjs.org/@astryxdesign/core/-/core-0.7.20.tgz', license: 'MIT' } } }),
        'dependency-allowlist.json': JSON.stringify({ note: 'VideoQ は PolyForm Noncommercial。同梱フォントFigtree（OFL-1.1）は theme-neutral の node_modules から読む' }),
        'apps/web/src/ui/Button.tsx': "import * as stylex from '@stylexjs/stylex';\nimport { Button } from '@astryxdesign/core';\nimport '@astryxdesign/theme-neutral/theme.css';\nconst s = stylex.create({ root: { padding: 4 } });\nexport const B = () => <Button {...stylex.props(s.root)} />;\n",
        'apps/web/src/app.css': '@layer reset, astryx-base, astryx-theme, components;\n',
      }),
    });
    const { out } = pack(root);
    expect(check(root, out).result).toEqual(expect.objectContaining({ ok: true, errors: [] }));
  });

  it('passes the real starter snapshot packages/cli/core/core-template.json', () => {
    const root = repo({ 'packages/lib/dist/core-template.json': readFileSync(join(ROOT, 'packages/cli/core/core-template.json'), 'utf8') });
    const { out } = pack(root);
    expect(check(root, out).result).toEqual(expect.objectContaining({ ok: true, errors: [] }));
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
