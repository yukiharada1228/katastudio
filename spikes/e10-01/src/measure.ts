// Runs every measurement for the three options and prints (or with --write, stores) results/measure.json.
//   node src/measure.ts [--write]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractChains, type Chain } from './chain.ts';
import { listFiles, loadProject, type Project } from './project.ts';
import { check, ruleSize, type RuleSet, type Violation } from './rules.ts';

export const SPIKE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OPTIONS = ['a-layer', 'b-module', 'c-videoq'] as const;
export type Option = (typeof OPTIONS)[number];
/** rule-set variants: each runs on one fixture. `b-module-split` = b-module with the tRPC router as its own element type. */
export const VARIANTS: readonly { readonly id: string; readonly fixture: Option }[] = [
  { id: 'a-layer', fixture: 'a-layer' },
  { id: 'b-module', fixture: 'b-module' },
  { id: 'b-module-split', fixture: 'b-module' },
  { id: 'c-videoq', fixture: 'c-videoq' },
];

export const rulesOf = (id: string): RuleSet => JSON.parse(readFileSync(join(SPIKE, 'rules', `${id}.json`), 'utf8')) as RuleSet;
const fixture = (o: Option) => join(SPIKE, 'fixtures', o);

const loc = (text: string) => text.split('\n').filter((l) => l.trim() !== '').length;
const area = (f: string) => f.split('/').slice(0, f.startsWith('apps/') ? 3 : 2).join('/');

function base(rules: RuleSet, p: Project) {
  const c = check(p, rules);
  const internal = p.edges.filter((e) => e.to && !e.to.startsWith('external:'));
  const cross = internal.filter((e) => {
    const a = c.classified[e.from];
    const b = c.classified[e.to!];
    return a?.context && b?.context && a.context !== b.context;
  });
  const dirs = new Set(p.files.map((f) => dirname(f)));
  return {
    files: p.files.length,
    loc: p.files.reduce((n, f) => n + loc(readFileSync(p.abs(f), 'utf8')), 0),
    directories: dirs.size,
    maxDepth: Math.max(...p.files.map((f) => f.split('/').length)),
    importEdges: {
      internalRuntime: internal.filter((e) => !e.typeOnly).length,
      internalTypeOnly: internal.filter((e) => e.typeOnly).length,
      external: p.edges.filter((e) => e.to?.startsWith('external:')).length,
      reexports: p.edges.filter((e) => e.kind === 'reexport').length,
      crossContext: cross.length,
      crossContextList: cross.map((e) => `${e.from} -> ${e.to}${e.typeOnly ? ' (type)' : ''}`),
    },
    elementTypes: [...new Set(Object.values(c.classified).map((x) => x?.type ?? '<unclassified>'))].sort(),
    filesWithoutContext: Object.entries(c.classified).filter(([, x]) => x && !x.context).map(([f]) => f),
    ruleSize: ruleSize(rules),
    typecheckDiagnostics: p.diagnostics,
    violations: c.violations,
    fileCycles: c.fileCycles,
    contextCycles: c.contextCycles,
  };
}

interface Negative {
  readonly id: string;
  readonly title: string;
  readonly file: string;
  readonly code: string;
  readonly expect: readonly Violation['rule'][];
}

function negatives(o: Option, rules: RuleSet, baseViolations: readonly Violation[]) {
  const list = JSON.parse(readFileSync(join(SPIKE, 'negatives', `${o}.json`), 'utf8')) as Negative[];
  const key = (v: Violation) => `${v.rule}|${v.from}|${v.to}|${v.detail}`;
  const before = new Set(baseViolations.map(key));
  return list.map((n) => {
    const original = readFileSync(join(fixture(o), n.file), 'utf8');
    const p = loadProject(fixture(o), new Map([[n.file, `${original}${n.code}\n`]]));
    const fresh = check(p, rules).violations.filter((v) => !before.has(key(v)));
    const hit = [...new Set(fresh.map((v) => v.rule))].sort();
    return {
      id: n.id,
      title: n.title,
      file: n.file,
      code: n.code,
      expect: n.expect,
      detected: n.expect.some((r) => hit.includes(r)),
      found: fresh.map((v) => `${v.rule}: ${v.detail}`),
      typecheckDiagnostics: p.diagnostics.length,
    };
  });
}

function scenario(o: Option, baseRules: RuleSet, sid: string, baseFiles: ReadonlySet<string>) {
  const dir = join(SPIKE, 'scenarios', sid, o);
  const overlay = new Map<string, string>();
  for (const f of listFiles(dir)) overlay.set(f, readFileSync(join(dir, f), 'utf8'));
  // `_rules.json`: the change also had to edit the architecture rules (counted as one modified file)
  const rulesText = overlay.get('_rules.json');
  overlay.delete('_rules.json');
  const rules = rulesText ? (JSON.parse(rulesText) as RuleSet) : baseRules;
  const modified: string[] = [];
  const added: string[] = [];
  let unchanged = 0;
  for (const [f, text] of overlay) {
    if (!baseFiles.has(f) && !existsSync(join(fixture(o), f))) added.push(f);
    else if (readFileSync(join(fixture(o), f), 'utf8') !== text) modified.push(f);
    else unchanged++;
  }
  if (rulesText) modified.push(`rules/${o}.json (architecture rules)`);
  const touched = [...modified, ...added].sort();
  const p = loadProject(fixture(o), overlay);
  const c = check(p, rules);
  const contexts = new Set(touched.map((f) => c.classified[f]?.context ?? '<none>'));
  const changedLines = touched.reduce((n, f) => {
    if (!overlay.has(f)) return n + 1;
    const after = overlay.get(f)!.split('\n');
    if (added.includes(f)) return n + after.filter((l) => l.trim()).length;
    const before = new Set(readFileSync(join(fixture(o), f), 'utf8').split('\n'));
    return n + after.filter((l) => l.trim() && !before.has(l)).length;
  }, 0);
  return {
    modified: modified.sort(),
    added: added.sort(),
    unchangedOverlayFiles: unchanged,
    filesTouched: touched.length,
    directoriesTouched: new Set(touched.map((f) => dirname(f))).size,
    areasTouched: [...new Set(touched.map(area))].sort(),
    elementTypesTouched: [...new Set(touched.map((f) => c.classified[f]?.type ?? '<unclassified>'))].sort(),
    contextsTouched: [...contexts].sort(),
    addedOrChangedLines: changedLines,
    typecheckDiagnostics: p.diagnostics,
    violations: c.violations,
    chains: extractChains(p, rules).map(summarize),
  };
}

const summarize = (c: Chain) => ({
  screen: `${c.screen.file}:${c.screen.line}`,
  call: c.call,
  procedure: c.procedure ? `${c.procedure.file}:${c.procedure.line}#${c.procedure.name}` : null,
  via: c.procedureToUseCase,
  handler: c.handler ? `${c.handler.file}:${c.handler.line}` : null,
  useCases: c.useCases.map((l) => `${l.file}#${l.name}`),
  ports: c.ports.map((l) => `${l.file}#${l.name}`),
  adapters: c.adapters.map((l) => `${l.file}#${l.name}`),
  tables: c.tables,
  portsWithoutAdapter: c.portsWithoutAdapter,
  hops: c.hops,
});

export function measure() {
  const scenarios = readdirSync(join(SPIKE, 'scenarios')).filter((d) => !d.startsWith('.')).sort();
  const out: Record<string, unknown> = {};
  for (const v of VARIANTS) {
    const o = v.fixture;
    const rules = rulesOf(v.id);
    const p = loadProject(fixture(o));
    const b = base(rules, p);
    const files = new Set(p.files);
    out[v.id] = {
      fixture: o,
      base: b,
      chains: extractChains(p, rules).map(summarize),
      negatives: negatives(o, rules, b.violations),
      scenarios: Object.fromEntries(scenarios.map((s) => [s, scenario(o, rules, s, files)])),
    };
  }
  return out;
}

if (import.meta.main) {
  const result = { generatedBy: 'spikes/e10-01/src/measure.ts', ...measure() };
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (process.argv.includes('--write')) writeFileSync(join(SPIKE, 'results', 'measure.json'), text);
  else process.stdout.write(text);
}
