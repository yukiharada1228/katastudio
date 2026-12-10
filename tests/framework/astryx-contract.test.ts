// E39-01 (ADR-032, ADR-043): the Astryx adoption contract, the starter allowlist and the ADR blocks agree,
// and the forbidden source patterns of the contract catch StyleX source while allowing pre-built usage.
// Facts from the npm registry (versions, peers, licenses) were taken by hand on 2026-12-10 and are recorded in
// docs/design-system/astryx-contract.md; this test checks what can be checked offline.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Pkg { name: string; version: string; version_basis: string; license: string; dependency_type: string; usage: string; classification: string; license_text?: { status: string } }
interface Allowlist {
  packages: Pkg[];
  excluded: { name: string }[];
  pending: { name: string; adr: string }[];
  peer_constraints: { package: string; peer: string; videoq_range: string }[];
  design_diffs: { id: string; handling: string }[];
}

const CONTRACT_PATH = 'docs/design-system/astryx-contract.md';
const contract = readFileSync(CONTRACT_PATH, 'utf8');
const al = JSON.parse(readFileSync('packages/starter/dependency-allowlist.json', 'utf8')) as Allowlist;
const adrs = readFileSync('planning/src/adrs.txt', 'utf8');
const adrBlock = (id: string) => {
  const start = adrs.indexOf(`# ${id} |`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const next = adrs.indexOf('\n# ADR-', start + 1);
  return adrs.slice(start, next === -1 ? undefined : next);
};
const adr032 = adrBlock('ADR-032');
const adr043 = adrBlock('ADR-043');
const byName = new Map(al.packages.map((p) => [p.name, p]));

const ASTRYX_VERSION = '0.7.20';
const STYLEX_VERSION = '0.19.2';
const ASTRYX = ['@astryxdesign/core', '@astryxdesign/theme-neutral', '@astryxdesign/cli'];

const forbidden = (() => {
  const m = /```json astryx-forbidden-patterns\n([\s\S]*?)\n```/.exec(contract);
  expect(m, 'forbidden pattern block').not.toBeNull();
  return (JSON.parse(m?.[1] ?? '[]') as { id: string; pattern: string }[]).map((f) => ({ id: f.id, re: new RegExp(f.pattern) }));
})();
const violations = (src: string) => forbidden.filter((f) => f.re.test(src)).map((f) => f.id);

describe('Astryx adoption contract (E39-01, ADR-032)', () => {
  it('pins core, theme and cli to one exact version and StyleX as a runtime dependency (AT01)', () => {
    for (const n of ASTRYX) {
      const p = byName.get(n);
      expect(p, n).toBeDefined();
      expect(p?.version, n).toBe(ASTRYX_VERSION);
      expect(p?.version_basis, n).toBe('ADR-032');
      expect(p?.license, n).toBe('MIT');
      expect(contract, n).toContain(`\`${n}\` | \`${ASTRYX_VERSION}\``);
      expect(adr032, n).toContain(n);
    }
    expect(byName.get('@astryxdesign/cli')?.dependency_type).toBe('devDependencies');
    expect(byName.get('@astryxdesign/core')?.dependency_type).toBe('dependencies');
    const stylex = byName.get('@stylexjs/stylex');
    expect(stylex?.version).toBe(STYLEX_VERSION);
    expect(stylex?.dependency_type).toBe('dependencies');
    expect(stylex?.version_basis).toBe('ADR-032');
    expect(contract).toContain(`\`@stylexjs/stylex\` | \`${STYLEX_VERSION}\` | dependencies`);
    // theme-neutral requires core with an exact peer: the pinned versions must be equal
    const themePeer = al.peer_constraints.find((c) => c.package === '@astryxdesign/theme-neutral' && c.peer === '@astryxdesign/core');
    expect(themePeer?.videoq_range).toBe(byName.get('@astryxdesign/core')?.version);
    // the pending Astryx entries are gone once ADR-032 is accepted
    expect(al.pending.filter((x) => x.adr === 'ADR-032')).toEqual([]);
    expect(al.design_diffs.find((d) => d.id === 'D07')?.handling).toContain('ADR-032');
  });

  it('records the check commands and the retrieval date in ADR-032 and the contract (AT01)', () => {
    expect(adr032).toMatch(/^STATUS accepted$/m);
    expect(adr032).toMatch(/^DEC 2026-12-10、委任に基づく決定（docs\/planning\/delegation\.md）/m);
    expect(adr032).toContain('委任に基づく決定（docs/planning/delegation.md）');
    expect(adr032).toMatch(/^FIND .*npm view.*2026-12-10/m);
    expect(adr032).toMatch(/^VER npm view @astryxdesign\/core@0\.7\.20 /m);
    expect(adr032).toContain(`0.7.20`);
    for (const cmd of [
      `npm view @astryxdesign/core@${ASTRYX_VERSION}`,
      `npm view @astryxdesign/theme-neutral@${ASTRYX_VERSION}`,
      `npm view @astryxdesign/cli@${ASTRYX_VERSION}`,
      `npm view @stylexjs/stylex@${STYLEX_VERSION}`,
      'npm pack --ignore-scripts',
    ]) expect(contract, cmd).toContain(cmd);
    expect(contract).toContain('取得日 2026-12-10');
  });

  it('never allows the StyleX source build, Astryx lab/canary packages or the unrelated unscoped "astryx" package', () => {
    for (const n of ['@astryxdesign/build', '@stylexjs/unplugin', '@stylexjs/babel-plugin', '@astryxdesign/lab', '@astryxdesign/charts', '@astryxdesign/vega', 'astryx']) {
      expect(byName.has(n), n).toBe(false);
    }
  });

  it('states that starter-ui does not distribute stylex.create sources, and why (AT02)', () => {
    expect(contract).toMatch(/starter-ui はこれらを含むソースを\*\*配布しない\*\*/);
    for (const s of ['stylex.create', 'swizzle', 'xstyle', '公式ページテンプレート', '追加ビルドプラグイン', '@astryxdesign/build']) expect(contract, s).toContain(s);
    expect(adr032).toContain('starter-ui にはこれらを含むソースを配布しない');
    expect(adr032).toMatch(/理由: Bは `stylex\.create` を含むソースが1つでも入ると/);
  });

  it('flags StyleX source and the source-build entry points (negative cases)', () => {
    const bad: [string, string][] = [
      ['F1', "const styles = stylex.create({ root: { color: 'red' } });"],
      ['F1', 'const v = stylex.defineVars({ a: 1 });'],
      ['F2', "import * as stylex from '@stylexjs/stylex';"],
      ['F2', "const s = require('@stylexjs/stylex');"],
      ['F3', '<Button xstyle={styles.root} />'],
      ['F3', '<Field containerXstyle={styles.box} />'],
      ['F4', '{ "file": "components/astryx/astryx-swizzle.json" }'],
      ['F6', "import { neutralTheme } from '@astryxdesign/theme-neutral';"],
      ['F7', "import { Button } from '@astryxdesign/core/src/Button/Button';"],
      ['F8', '"@astryxdesign/build": "0.7.20"'],
      ['F8', "import astryxStylex from '@astryxdesign/build';"],
      ['F9', '"astryx": "0.0.0"'],
      ['F9', '"astryx": "^0.0.0"'],
      ['F9', 'npx astryx init'],
    ];
    for (const [id, src] of bad) expect(violations(src), src).toContain(id);
  });

  it('catches the evasions found in review: side-effect imports, subpaths, other plugins, runners, template literals, newlines', () => {
    const bad: [string, string][] = [
      // F1: line breaks, bracket and optional access, other API members
      ['F1', 'const s = stylex\n  .create({ a: {} });'],
      ['F1', "const s = stylex['create']({ a: {} });"],
      ['F1', 'const s = stylex?.props(a);'],
      ['F1', 'const t = stylex.defineConsts({ a: 1 });'],
      ['F1', 'const c = stylex.types.color("red");'],
      // F2: side-effect, export-from, dynamic, template literal, subpath
      ['F2', "import '@stylexjs/stylex';"],
      ['F2', 'import "@stylexjs/stylex"'],
      ['F2', "export * from '@stylexjs/stylex';"],
      ['F2', 'const s = await import(`@stylexjs/stylex`);'],
      ['F2', "import { inject } from '@stylexjs/stylex/lib/stylex-inject';"],
      ['F2', "import type { StyleXStyles } from '@stylexjs/stylex';"],
      // F6: template literal specifier
      ['F6', 'const t = await import(`@astryxdesign/theme-neutral`);'],
      // F7: aliases and CSS paths into src/
      ['F7', "alias: { '@astryx': 'node_modules/@astryxdesign/core/src/index.ts' }"],
      ['F7', '@import "@astryxdesign/core/src/reset.css";'],
      // F8: subpaths and every StyleX build plugin
      ['F8', "import stylex from '@stylexjs/unplugin/vite';"],
      ['F8', "import stylexPlugin from '@astryxdesign/build/vite';"],
      ['F8', "plugins: { '@stylexjs/postcss-plugin': { include: ['src/**/*.tsx'] } }"],
      ['F8', "import stylex from '@stylexjs/rollup-plugin';"],
      ['F8', "const StylexPlugin = require('@stylexjs/webpack-plugin');"],
      ['F8', "const withStylex = require('@stylexjs/nextjs-plugin');"],
      ['F8', '"@stylexjs/babel-plugin": "^0.19.1"'],
      ['F8', 'import x from `@stylexjs/unplugin`;'],
      // F9: every download runner, flags, versions, aliases and installs
      ['F9', 'bunx astryx init'],
      ['F9', 'bun x astryx init'],
      ['F9', 'pnpm dlx astryx init'],
      ['F9', 'yarn dlx astryx init'],
      ['F9', 'npm exec astryx -- init'],
      ['F9', 'npx -y astryx init'],
      ['F9', 'npx astryx@latest'],
      ['F9', 'npx astryx'],
      ['F9', '"astryx": "npm:astryx@0.0.0"'],
      ['F9', '"astryx-cli": "npm:astryx@0.0.0"'],
      ['F9', '"astryx": "latest"'],
      ['F9', '"astryx": "*"'],
      ['F9', 'npm install astryx'],
      ['F9', 'pnpm add -D astryx'],
      // F10: turning on the `source` export condition
      ['F10', "resolve: { conditions: ['source', 'import', 'module', 'browser', 'default'] }"],
      ['F10', "resolve: {\n  conditions: [\n    'source',\n  ],\n}"],
      ['F10', '"compilerOptions": { "customConditions": ["source"] }'],
      ['F10', "esbuild.build({ conditions: ['source'] })"],
      ['F10', "nodeResolve({ exportConditions: ['source'] })"],
      ['F10', 'node --conditions=source server.mjs'],
      ['F10', 'NODE_OPTIONS="--conditions source" vite build'],
      ['F10', 'node -C source app.mjs'],
    ];
    for (const [id, src] of bad) expect(violations(src), JSON.stringify(src)).toContain(id);
  });

  it('records that the source condition covers the allowed imports, not only the root export (F7, F10)', () => {
    expect(contract).toContain('185件中179件');
    expect(contract).toContain('"source":"./src/Button/index.ts"');
    expect(contract).toMatch(/許可した import もすべて `source` を持つ/);
    expect(adr032).toContain('exports 185件中179件');
    expect(adr032).not.toMatch(/"\." に source 条件（\.\/src\/index\.ts）があり/);
    expect(adr032).toContain('`source` 条件を有効にする設定');
  });

  it('allows pre-built components, className and the built theme (positive cases)', () => {
    const good = [
      "import { Button } from '@astryxdesign/core/Button';",
      "import { Theme } from '@astryxdesign/core/theme';",
      "import { neutralTheme } from '@astryxdesign/theme-neutral/built';",
      "import '@astryxdesign/theme-neutral/theme.css';",
      '<Button className="p-8" style={{ marginTop: 4 }}>Save</Button>',
      '"scripts": { "astryx": "node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs" }',
      'npm run astryx -- component --list',
      "import { Button, Theme } from '@astryxdesign/core';",
      "import '@astryxdesign/core/astryx.css';",
      '"@stylexjs/stylex": "0.19.2"',
      '"@astryxdesign/core": "0.7.20"',
      'npx @astryxdesign/cli init --to .astryx --once',
      'pnpm exec astryx docs',
      "resolve: { conditions: ['import', 'module', 'browser', 'default'] }",
      '"compilerOptions": { "customConditions": ["development"] }',
      'const source = getSource();',
      'const styles = { root: "p-4" }; // stylexjs is not used here',
    ];
    for (const src of good) expect(violations(src), src).toEqual([]);
  });

  it('fixes the CSS layer order before any Tailwind import', () => {
    const css = /```css\n([\s\S]*?)\n```/.exec(contract)?.[1] ?? '';
    const lines = css.split('\n');
    expect(lines[0]).toBe('@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;');
    const firstTailwind = lines.findIndex((l) => l.includes('"tailwindcss'));
    expect(firstTailwind).toBeGreaterThan(0);
    expect(css).not.toMatch(/@import "tailwindcss";/);
    const order = ['@astryxdesign/core/reset.css', '@astryxdesign/core/astryx.css', '@astryxdesign/theme-neutral/theme.css', '@astryxdesign/core/tailwind-theme.css', 'tailwindcss/utilities.css'];
    const idx = order.map((s) => css.indexOf(s));
    expect(idx.every((i) => i > 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('lists the old UI exclusions consistently with the E09-01 inventory and ADR-031 excluded list', () => {
    const oldUiDeps = ['@radix-ui/react-checkbox', '@radix-ui/react-select', '@radix-ui/react-slot', 'class-variance-authority', 'clsx', 'tailwind-merge'];
    const excluded = new Set(al.excluded.map((x) => x.name));
    const inventory = readFileSync('docs/framework/videoq-inventory.md', 'utf8');
    for (const n of oldUiDeps) {
      expect(excluded.has(n), n).toBe(true);
      expect(contract, n).toContain(n);
      expect(inventory, n).toContain(n);
    }
    for (const path of ['apps/web/src/components/ui/', 'apps/web/src/lib/digital-agency/', 'apps/web/components.json', 'apps/web/src/styles/']) {
      expect(contract, path).toContain(path);
      expect(inventory, path).toContain(path);
    }
  });

  it('handles astryx init and Japanese fonts', () => {
    expect(contract).toContain('Studioもstarterも実行しない');
    expect(contract).toContain('日本語フォントは同梱しない');
  });

  it('decides naming, notices and redistribution under the owner delegation of 2026-12-10 (E39-01 follow-up)', () => {
    // the three questions once left to the owner are resolved by a delegated decision, and ADR-032 stays accepted
    expect(adr032).toMatch(/^STATUS accepted$/m);
    expect(adr032).not.toMatch(/^HUM 所有者確認待ち/m);
    expect(adr032).toMatch(/^HUM 名称・ライセンス表示・同梱.*2026-12-10、所有者が個別に委任し.*解決済み/m);
    for (const n of ['(9) 名称', '(10) 表示', '(11) 同梱・再配布']) expect(adr032, n).toContain(n);
    expect(adr032).toContain('委任に基づく決定（docs/planning/delegation.md）');
    expect(adr032).toMatch(/^FIND E39-01-legal（2026-12-10取得）: Meta Open Source Trademark Policy/m);
    expect(contract).toMatch(/## 10\. 名称・ライセンス表示・同梱（委任に基づく決定）/);
    expect(contract).not.toMatch(/所有者確認待ち（決めていない）/);
    expect(contract).toContain('**この節は法的助言ではない。**');
    // (1) naming: nominative use only, no Meta/Astryx in names, no endorsement; the Studio Skill is not named after Astryx
    expect(contract).toContain('https://opensource.fb.com/legal/trademark/');
    expect(contract).toContain('提携しておらず、推奨・後援も受けていない');
    expect(contract).not.toContain('`astryx-ui` Skill');
    expect(adr032).not.toContain('astryx-ui');
    // (2) notices: the file name, its source text and who writes it
    expect(contract).toContain('**`THIRD_PARTY_NOTICES.md`**');
    expect(contract).toContain('Copyright (c) 2026 Meta Platforms, Inc.');
    expect(contract).toContain('node_modules/@astryxdesign/cli/LICENSE');
    expect(contract).toContain('`npm run notices`');
    // (3) no bundling; a new ADR is needed to bundle
    expect(contract).toContain('**同梱・再配布しない。**');
    expect(contract).toContain('**新しいADR**');
    // every primary source of section 10.4 carries the retrieval date
    expect(contract).toMatch(/### 10\.4 一次資料（取得日 2026-12-10）/);
    // the follow-up issues carry the decision
    const issues = ['b', 'd', 'g'].map((x) => readFileSync(`planning/src/issues-${x}.txt`, 'utf8')).join('\n');
    expect(issues.match(/^NOTE 2026-12-10（E39-01追補、ADR-032 DEC\(9\)〜\(11\)/gm)?.length).toBe(7);
    expect(readFileSync('docs/legal/third-party-licenses.md', 'utf8')).toContain('### 2.5 Astryx・StyleX・Figtree（名称・表示・同梱）');
    expect(readFileSync('docs/planning/delegation.md', 'utf8')).toContain('E39-01（ADR-032）');
  });

  it('accepts the three-package UI split of ADR-043 with the dependency direction enforced by the license check', () => {
    expect(adr043).toMatch(/^STATUS accepted$/m);
    expect(adr043).toMatch(/^DEC 2026-12-10、委任に基づく決定（docs\/planning\/delegation\.md）: Aを採用する/m);
    const licensing = readFileSync('LICENSING.md', 'utf8');
    expect(licensing).toContain('`packages/starter-ui` は `packages/studio-ui` に依存しない');
    for (const p of ['packages/studio-ui', 'packages/starter-ui', 'packages/design-tokens']) expect(licensing, p).toContain(p);
  });

  it('contains no e-mail address, UUID or secret canary (security)', () => {
    for (const [name, text] of [[CONTRACT_PATH, contract], ['ADR-032', adr032], ['ADR-043', adr043]] as const) {
      expect(text, name).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}/);
      expect(text, name).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
      expect(text, name).not.toMatch(/KATA_CANARY_/);
      expect(text, name).not.toMatch(/noreply/);
    }
  });
});
