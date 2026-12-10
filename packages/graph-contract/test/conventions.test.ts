// E10-03-AT03: docs/framework/conventions.md agrees with the starter's architecture/rules.json, and the starter's
// source files (when present) classify into exactly one layer.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULE_IDS, classifyFile, isCodeFile, validateRules, type ArchitectureRules } from '../src/index.ts';

const REPO = join(import.meta.dirname, '../../..');
const STARTER = join(REPO, 'packages/starter');
const DOC = readFileSync(join(REPO, 'docs/framework/conventions.md'), 'utf8');
const rules = ((): ArchitectureRules => {
  const r = validateRules(JSON.parse(readFileSync(join(STARTER, 'architecture/rules.json'), 'utf8')), { today: '2026-12-10' });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.rules;
})();

function section(title: string): string {
  const start = DOC.indexOf(`\n## ${title}`);
  if (start < 0) throw new Error(`section ${title} not found`);
  const end = DOC.indexOf('\n## ', start + 1);
  return DOC.slice(start, end < 0 ? undefined : end);
}
/** rows of the first table in a section, as cell arrays (header and separator removed) */
function rows(title: string): string[][] {
  const lines = section(title)
    .split('\n')
    .filter((l) => l.startsWith('|'));
  return lines.slice(2).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
}
const ticks = (cell: string): string[] => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

describe('E10-03-AT03: conventions.md and the starter rules.json agree', () => {
  it('every example path of "2. 配置" classifies into the documented layer', () => {
    const table = rows('2. 配置');
    expect(table.length).toBeGreaterThan(10);
    for (const [pathCell, layerCell] of table) {
      const [path] = ticks(pathCell!);
      const [layer] = ticks(layerCell!);
      expect(classifyFile(rules, path!), path).toMatchObject({ status: 'classified', layer });
    }
  });
  it('"2. 配置" covers every layer of rules.json', () => {
    const documented = new Set(rows('2. 配置').map((r) => ticks(r[1]!)[0]));
    expect([...documented].sort()).toEqual(rules.layers.map((l) => l.name).sort());
  });
  it('"3. 依存の向き" is the allow table of rules.json', () => {
    for (const [fromCell, runtimeCell, typeOnlyCell, ruleCell] of rows('3. 依存の向き')) {
      const [from] = ticks(fromCell!);
      if (rules.compositionRoots.includes(from!)) continue;
      const entry = rules.dependencies.find((d) => d.from === from);
      expect(entry, from).toBeDefined();
      expect(ticks(runtimeCell!).sort(), `${from} runtime`).toEqual([...entry!.runtime].sort());
      expect(ticks(typeOnlyCell!).sort(), `${from} typeOnly`).toEqual([...(entry!.typeOnly ?? [])].sort());
      expect(ticks(ruleCell!), `${from} rule`).toEqual([entry!.rule]);
    }
    const documented = rows('3. 依存の向き').map((r) => ticks(r[0]!)[0]);
    expect(documented.sort()).toEqual(rules.layers.map((l) => l.name).sort());
  });
  it('"6. 規則ID" lists exactly the rule IDs of architecture-rules@1', () => {
    expect(rows('6. 規則ID').map((r) => ticks(r[0]!)[0]).sort()).toEqual([...RULE_IDS].sort());
  });
});

/** Template roots: directories under packages/starter that contain apps/ or packages/ with TypeScript sources. */
function starterSources(): { root: string; files: string[] }[] {
  const out: { root: string; files: string[] }[] = [];
  const walk = (dir: string): string[] =>
    readdirSync(dir)
      .filter((n) => n !== 'node_modules')
      .flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
  const visit = (dir: string) => {
    if (existsSync(join(dir, 'apps')) || existsSync(join(dir, 'packages'))) {
      const files = ['apps', 'packages']
        .filter((d) => existsSync(join(dir, d)))
        .flatMap((d) => walk(join(dir, d)))
        .map((f) => relative(dir, f).split(sep).join('/'))
        .filter(isCodeFile);
      out.push({ root: relative(REPO, dir).split(sep).join('/') || '.', files });
      return;
    }
    for (const n of readdirSync(dir)) if (n !== 'node_modules' && statSync(join(dir, n)).isDirectory()) visit(join(dir, n));
  };
  visit(STARTER);
  return out;
}

describe('E10-03-AT03: the starter implementation follows the layout', () => {
  it('every starter source file in scope classifies into exactly one layer', () => {
    const bad: string[] = [];
    for (const { root, files } of starterSources())
      for (const f of files) {
        const c = classifyFile(rules, f);
        if (c.status !== 'classified' && c.status !== 'out-of-scope') bad.push(`${root}/${f}: ${c.status}`);
      }
    expect(bad).toEqual([]);
  });
});

// E10-02: the booking fixture of the starter (packages/starter/test/fixtures/booking) is laid out as an app root.
describe('E10-02: the starter booking fixture follows the layout', () => {
  const FIXTURE = join(STARTER, 'test/fixtures/booking');
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  const files = ['apps', 'packages']
    .flatMap((d) => walk(join(FIXTURE, d)))
    .map((f) => relative(FIXTURE, f).split(sep).join('/'))
    .filter(isCodeFile);

  it('every fixture source file classifies into exactly one layer (module tests are out of scope)', () => {
    const got = Object.fromEntries(
      files.map((f) => {
        const c = classifyFile(rules, f);
        return [f, c.status === 'classified' ? c.layer : c.status];
      }),
    );
    const layers = new Set(rules.layers.map((l) => l.name));
    expect(Object.entries(got).filter(([, v]) => !layers.has(v) && v !== 'out-of-scope')).toEqual([]);
    expect(got).toMatchObject({
      'packages/shared/domain-kit.ts': 'shared',
      'packages/modules/booking/domain/booking.ts': 'domain',
      'packages/modules/booking/application/ports.ts': 'application',
      'packages/modules/booking/application/create-booking.ts': 'application',
      'packages/modules/booking/contracts.ts': 'contracts',
      'packages/modules/booking/adapters/router.ts': 'http-adapter',
      'packages/modules/booking/adapters/drizzle-booking-repository.ts': 'adapter',
      'packages/modules/booking/adapters/in-memory-booking-repository.ts': 'adapter',
      'packages/modules/booking/adapters/schema.ts': 'adapter',
      'packages/modules/booking/index.ts': 'module-public',
      'packages/modules/booking/test/booking-scenario.ts': 'out-of-scope',
      'apps/api/src/router.ts': 'api-router',
      'apps/api/src/composition.ts': 'composition',
      'apps/api/src/db-schema.ts': 'db-schema',
    });
  });
});
