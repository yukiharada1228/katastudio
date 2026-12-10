// E38-02: the web base of packages/starter (apps/web) and the booking fixture's screens. Runs without the starter's
// node_modules: no old-UI code or package (AT04), the web layer reaches the server only through `import type`
// (ADR-041 arch/dep/web-type-only), only the packages rules.json allows for the web layer, and the static route
// table of docs/framework/conventions.md C1. The screens themselves are tested in the starter (test/web, jsdom).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const STARTER = 'packages/starter';
const WEB_ROOTS = ['apps/web', 'test/fixtures/booking/apps/web', 'test/web'];
const CODE = /\.(?:ts|tsx|js|jsx|mjs|cjs|html|css)$/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    if (n === 'node_modules' || n === 'dist') return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [relative(STARTER, p).split(sep).join('/')];
  });
const webFiles = WEB_ROOTS.flatMap((r) => walk(join(STARTER, r))).filter((f) => CODE.test(f)).sort();
const text = (f: string) => readFileSync(join(STARTER, f), 'utf8');

/** Module specifiers of import / export-from / dynamic import / require statements, with whether the statement is type-only. */
export function importsOf(source: string): { spec: string; typeOnly: boolean }[] {
  const out: { spec: string; typeOnly: boolean }[] = [];
  const statement = /^\s*(import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
  for (const m of source.matchAll(statement)) out.push({ spec: m[3] ?? '', typeOnly: Boolean(m[2]) });
  for (const m of source.matchAll(/\b(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ spec: m[1] ?? '', typeOnly: false });
  return out;
}

// AT04: old UI of the extraction source (Digital Agency design system, shadcn-style ui folder, Radix, cva, tailwind-merge).
const OLD_UI_PACKAGE = /^(?:@radix-ui\/|radix-ui$|class-variance-authority$|cva$|tailwind-merge$|@digital-go-jp\/|clsx$)/;
const OLD_UI_PATH = /(?:^|\/)(?:components\/ui|lib\/digital-agency|digital-agency|styles)(?:\/|$)|(?:^|\/)lib\/utils(?:\.ts)?$/;

export function oldUiFindings(file: string, source: string): string[] {
  const findings: string[] = [];
  if (OLD_UI_PATH.test(file)) findings.push(`${file}: old-UI path`);
  for (const { spec } of importsOf(source)) {
    if (OLD_UI_PACKAGE.test(spec)) findings.push(`${file}: imports ${spec}`);
    if (OLD_UI_PATH.test(spec)) findings.push(`${file}: imports ${spec}`);
  }
  if (/digital-agency|digital-go-jp/i.test(source)) findings.push(`${file}: names the Digital Agency design system`);
  return findings;
}

describe('no old UI in the web base (E38-02-AT04)', () => {
  it('finds no old-UI path and no direct import of Radix, cva or tailwind-merge', () => {
    expect(webFiles.length).toBeGreaterThan(10);
    expect(webFiles.flatMap((f) => oldUiFindings(f, text(f)))).toEqual([]);
  });

  it('declares none of those packages in the starter manifest', () => {
    const manifest = JSON.parse(text('package.json')) as Record<string, Record<string, string> | undefined>;
    const names = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((s) => Object.keys(manifest[s] ?? {}));
    expect(names.filter((n) => OLD_UI_PACKAGE.test(n))).toEqual([]);
  });

  it('negative: the detector reports each kind of old-UI use', () => {
    const cases: [string, string][] = [
      ['apps/web/src/pages/a.tsx', "import * as Dialog from '@radix-ui/react-dialog';"],
      ['apps/web/src/pages/a.tsx', 'import { Slot } from "radix-ui";'],
      ['apps/web/src/pages/a.tsx', "import { cva } from 'class-variance-authority';"],
      ['apps/web/src/pages/a.tsx', "import { twMerge } from 'tailwind-merge';"],
      ['apps/web/src/pages/a.tsx', "import { Button } from '../components/ui/button';"],
      ['apps/web/src/pages/a.tsx', "export { cn } from '../lib/utils';"],
      ['apps/web/src/pages/a.tsx', "const m = await import('@radix-ui/react-select');"],
      ['apps/web/src/components/ui/button.tsx', 'export const Button = 1;'],
      ['apps/web/src/lib/digital-agency/theme.ts', 'export const x = 1;'],
      ['apps/web/src/pages/a.tsx', '// ported from digital-go-jp'],
    ];
    for (const [file, source] of cases) expect(oldUiFindings(file, source), source).not.toEqual([]);
    expect(oldUiFindings('apps/web/src/pages/a.tsx', "import { useQuery } from '@tanstack/react-query';")).toEqual([]);
  });
});

describe('web layer dependencies (ADR-041, architecture/rules.json)', () => {
  const rules = JSON.parse(text('architecture/rules.json')) as { externals: { from: string; packages: string[] }[] };
  const allowed = new Set(rules.externals.find((e) => e.from === 'web')?.packages ?? []);
  // Files of the web layer (apps/*/src/** of rules.json), tests excluded.
  const layerFiles = webFiles.filter((f) => /^(?:test\/fixtures\/[^/]+\/)?apps\/web\/src\/.*\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

  it('reaches the API only through `import type` of apps/api/src/router.ts', () => {
    expect(layerFiles.length).toBeGreaterThan(10);
    const serverImports = layerFiles.flatMap((f) =>
      importsOf(text(f))
        .filter(({ spec }) => /(?:^|\/)(?:api|packages)\//.test(spec))
        .map(({ spec, typeOnly }) => ({ f, spec, typeOnly })),
    );
    expect(serverImports.length).toBeGreaterThan(0);
    for (const i of serverImports) {
      expect(i.typeOnly, `${i.f}: ${i.spec}`).toBe(true);
      expect(i.spec, i.f).toMatch(/(?:^|\/)api\/src\/router$/);
    }
  });

  it('imports only the packages allowed for the web layer (and no Studio, auth or server package)', () => {
    for (const f of layerFiles) {
      for (const { spec } of importsOf(text(f))) {
        if (spec.startsWith('.')) continue;
        const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0] ?? spec;
        expect(allowed.has(name), `${f}: ${spec}`).toBe(true);
      }
    }
  });

  it('keeps nothing in browser storage or cookies and reads no build-time environment value', () => {
    for (const f of layerFiles) {
      const t = text(f);
      expect(t, f).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
      expect(t, f).not.toMatch(/import\.meta\.env/);
    }
  });
});

describe('static route table (docs/framework/conventions.md C1)', () => {
  for (const file of ['apps/web/src/routes.tsx', 'test/fixtures/booking/apps/web/src/routes.tsx']) {
    it(`${file} is one array literal of string paths and imported components`, () => {
      const t = text(file);
      const table = /export const routes = \[\n([\s\S]*?)\n\] as const satisfies RouteObject\[\];/.exec(t);
      expect(table, file).not.toBeNull();
      expect(t.match(/export const routes/g)).toHaveLength(1);
      const imported = new Set([...t.matchAll(/^import \{ (\w+) \} from "\.\/pages\/[\w-]+";$/gm)].map((m) => m[1]));
      for (const line of (table?.[1] ?? '').split('\n')) {
        const m = /^ {2}\{ path: "([^"]+)", Component: (\w+) \},$/.exec(line);
        expect(m, `${file}: ${line}`).not.toBeNull();
        expect(imported.has(m?.[2]), `${file}: ${line}`).toBe(true);
      }
    });
  }
});
