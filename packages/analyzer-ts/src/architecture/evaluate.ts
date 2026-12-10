// Stage 2: applies a validated architecture/rules.json to an extraction. A pure function (no I/O, no clock, no
// randomness): the `kata` CLI, CI and verification call the same implementation and get the same report.
//
// What is checked (docs/framework/conventions.md, ADR-006, ADR-041):
// - every file of the Program and every other code file is classified; in-scope files that match no layer, two
//   layers or are not normalized paths fail (arch/place/module-layout or arch/unknown/unclassified)
// - in-scope files whose imports could not be extracted (syntax errors, huge, symlink, not in the Program) fail as
//   arch/unknown/unresolved: an unchecked file is never a pass
// - per edge from an in-scope file: unresolved / unknown resolution, target classification (classifyEdgeTarget),
//   the layer table (runtime / typeOnly columns), external packages, module pairs, public entry and own entry
// - runtime file cycles (type-only edges excluded) and module cycles (type-only edges included)
// - composition-root layers that match no file
// - exceptions (one file, one rule, one target) turn a violation into `waived`; unknown results are never waived
// Not checked: arch/chain/procedure-direct-call (needs call analysis, E16-03). It is listed in `notEvaluated`.
// Imports only state that a file depends on another; nothing here infers execution order or function calls.
import {
  classifyEdgeTarget,
  classifyFile,
  compareStrings,
  NON_WAIVABLE_GROUPS,
  ruleGroup,
  type ArchitectureRules,
  type Classification,
  type DependencyEdgeKind,
  type RuleId,
} from '@katastudio/graph-contract';
import type {
  ArchitectureDiagnostic,
  ArchitectureReport,
  ClassifiedFile,
  Extraction,
  ImportEdge,
  ReportEdge,
  SourceRange,
} from './types.ts';

export const NOT_EVALUATED_RULES: readonly RuleId[] = ['arch/chain/procedure-direct-call'];

type Finding = Omit<ArchitectureDiagnostic, 'severity' | 'status' | 'revision'>;

const targetOf = (e: ImportEdge): string | null => {
  if (e.resolution.status !== 'resolved') return null;
  const t = e.resolution.target;
  return t.type === 'file' ? t.path : `external:${t.packageName}`;
};

const describe = (e: ImportEdge): string => `${e.typeOnly ? 'type-only ' : ''}${e.kind} ${e.specifier === null ? '(non-literal)' : JSON.stringify(e.specifier)}`;

function classificationProblem(c: Classification): { ruleId: RuleId; what: string } | null {
  switch (c.status) {
    case 'classified':
    case 'out-of-scope':
      return null;
    case 'unclassified':
      return { ruleId: c.rule, what: c.rule === 'arch/place/module-layout' ? 'is under a module root but matches no module layer' : 'matches no layer' };
    case 'ambiguous':
      return { ruleId: c.rule, what: `matches several layers (${c.candidates.map((h) => h.layer).join(', ')})` };
    case 'invalid-path':
      return { ruleId: c.rule, what: `is not a normalized project-relative path (${c.message})` };
    case 'outside-sources':
      return { ruleId: c.rule, what: 'is a project code file outside the rules’ sources (a test or an excluded file)' };
  }
}

/** Tarjan's strongly connected components; nodes and neighbours visited in sorted order (deterministic). */
function stronglyConnected(nodes: readonly string[], next: (n: string) => readonly string[]): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const out: string[][] = [];
  const strong = (v: string): void => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of next(v)) {
      if (!idx.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v) ?? 0, idx.get(w) ?? 0));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      for (;;) {
        const w = stack.pop() as string;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      out.push(comp.sort(compareStrings));
    }
  };
  for (const n of nodes) if (!idx.has(n)) strong(n);
  return out;
}

/** The shortest cycle through `start` inside `members` (BFS, sorted neighbours): start, ..., start. */
function cycleThrough(start: string, members: ReadonlySet<string>, next: (n: string) => readonly string[]): string[] {
  const prev = new Map<string, string>();
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i] as string;
    for (const w of next(v)) {
      if (!members.has(w)) continue;
      if (w === start) {
        const path = [start];
        for (let x: string | undefined = v; x !== undefined && x !== start; x = prev.get(x)) path.splice(1, 0, x);
        return [...path, start];
      }
      if (!prev.has(w)) {
        prev.set(w, v);
        queue.push(w);
      }
    }
  }
  return [start, start];
}

export interface EvaluateOptions {
  /** visit order hook for determinism tests: rearranges the extraction's edges before evaluation */
  arrangeEdges?: (edges: readonly ImportEdge[]) => ImportEdge[];
}

/** Applies validated rules (graph-contract `validateRules`) to an extraction. Pure and deterministic. */
export function evaluateArchitecture(rules: ArchitectureRules, extraction: Extraction, options: EvaluateOptions = {}): ArchitectureReport {
  const findings: Finding[] = [];
  const classifications = new Map<string, Classification>();
  const classify = (p: string): Classification => {
    let c = classifications.get(p);
    if (!c) {
      c = classifyFile(rules, p);
      classifications.set(p, c);
    }
    return c;
  };

  // files ------------------------------------------------------------------------------------------------------
  const inScope = new Map<string, ClassifiedFile>();
  const allFiles = [...extraction.files.map((f) => ({ path: f.path, file: f })), ...extraction.otherCodeFiles.map((p) => ({ path: p, file: null }))];
  for (const { path, file } of allFiles) {
    if (file && (file.reason === 'asset' || file.reason === 'not-in-program')) continue; // judged as edge targets / below
    const c = classify(path);
    const problem = classificationProblem(c);
    if (problem) findings.push({ ruleId: problem.ruleId, sourcePath: path, sourceRange: null, targetPath: null, edgeKind: null, message: `${path} ${problem.what}.` });
    if (c.status === 'out-of-scope') continue;
    if (c.status === 'classified') inScope.set(path, { path, layer: c.layer, module: c.module });
    // a file in scope whose imports were not extracted is not checked, so it can not pass
    const why =
      file === null
        ? 'is not part of the tsconfig Program'
        : file.status === 'failed'
          ? `has syntax errors (${file.error?.message ?? 'parse error'})`
          : file.status === 'skipped'
            ? `was not analyzed (${file.reason ?? 'skipped'})`
            : null;
    if (why)
      findings.push({
        ruleId: 'arch/unknown/unresolved',
        sourcePath: path,
        sourceRange: file?.error?.range ?? null,
        targetPath: null,
        edgeKind: null,
        message: `${path} ${why}; its imports could not be checked.`,
      });
  }

  // edges ------------------------------------------------------------------------------------------------------
  const deps = new Map(rules.dependencies.map((d) => [d.from, d]));
  const externals = new Map(rules.externals.map((e) => [e.from, new Set(e.packages)]));
  const roots = new Set(rules.compositionRoots);
  const publicLayers = new Set(rules.publicEntry.layers);
  const pairs = new Set(rules.modules.allowedPairs.map((p) => `${p.from}\u0000${p.to}`));

  const checked = (options.arrangeEdges ? options.arrangeEdges(extraction.edges) : [...extraction.edges]).filter((e) => inScope.has(e.from));
  const runtimeNext = new Map<string, Map<string, ImportEdge>>();
  const moduleNext = new Map<string, Map<string, ImportEdge>>();
  const firstEdge = (map: Map<string, Map<string, ImportEdge>>, a: string, b: string, e: ImportEdge) => {
    let m = map.get(a);
    if (!m) map.set(a, (m = new Map<string, ImportEdge>()));
    const prev = m.get(b);
    if (!prev || compareStrings(edgeKey(e), edgeKey(prev)) < 0) m.set(b, e);
  };

  for (const e of checked) {
    const src = inScope.get(e.from) as ClassifiedFile;
    const at = { sourcePath: e.from, sourceRange: e.range, edgeKind: e.kind };
    const res = e.resolution;
    if (res.status !== 'resolved') {
      const why = res.status === 'unresolved' ? `does not resolve (${res.reason})` : `can not be resolved statically (${res.reason}: ${res.detail})`;
      findings.push({ ...at, ruleId: 'arch/unknown/unresolved', targetPath: null, message: `${describe(e)} in ${e.from} ${why}.` });
      continue;
    }
    const target = res.target;
    if (target.type === 'external') {
      const name = target.packageName;
      const allowed = externals.get(src.layer) ?? new Set<string>();
      const builtinBase = name.startsWith('node:') ? name.split('/')[0] : undefined;
      if (!allowed.has(name) && !(builtinBase !== undefined && allowed.has(builtinBase)))
        findings.push({
          ...at,
          ruleId: 'arch/ext/allowed-packages',
          targetPath: `external:${name}`,
          message: `${src.layer} may not import the external package ${name} (${describe(e)} in ${e.from}); allowed: ${[...allowed].sort(compareStrings).join(', ') || 'none'}.`,
        });
      continue;
    }

    const tc = classifyEdgeTarget(rules, target.path);
    const problem = classificationProblem(tc);
    if (problem) {
      findings.push({ ...at, ruleId: problem.ruleId, targetPath: target.path, message: `${describe(e)} in ${e.from} imports ${target.path}, which ${problem.what}.` });
      continue;
    }
    if (tc.status !== 'classified') continue; // a non-code asset outside sources holds no imports
    const dst: ClassifiedFile = { path: target.path, layer: tc.layer, module: tc.module };

    // layer table
    if (!roots.has(src.layer) && dst.layer !== src.layer) {
      const entry = deps.get(src.layer);
      const runtimeOk = entry?.runtime.includes(dst.layer) ?? false;
      const typeOnlyOk = e.typeOnly && (entry?.typeOnly?.includes(dst.layer) ?? false);
      if (!runtimeOk && !typeOnlyOk) {
        const onlyTypes = !e.typeOnly && (entry?.typeOnly?.includes(dst.layer) ?? false);
        findings.push({
          ...at,
          // validateRules checked that the entry's rule is a dep/* rule of the catalog
          ruleId: (entry?.rule as RuleId | undefined) ?? 'arch/dep/adapter-inward',
          targetPath: dst.path,
          message: onlyTypes
            ? `${src.layer} may import ${dst.layer} only with a clause-level \`import type\` (${describe(e)} in ${e.from} -> ${dst.path} is a runtime import).`
            : `${src.layer} may not import ${dst.layer} (${describe(e)} in ${e.from} -> ${dst.path}).`,
        });
      }
    }

    // modules
    if (dst.module !== null && src.module !== dst.module) {
      if (!publicLayers.has(dst.layer))
        findings.push({
          ...at,
          ruleId: 'arch/pub/index-only',
          targetPath: dst.path,
          message: `${src.module === null ? e.from : `module ${src.module}`} imports ${dst.path} of module ${dst.module}; other modules and apps import a module only through its public entry (${describe(e)}).`,
        });
      if (src.module !== null && !pairs.has(`${src.module}\u0000${dst.module}`))
        findings.push({
          ...at,
          ruleId: 'arch/mod/allowed-pairs',
          targetPath: dst.path,
          message: `module ${src.module} may not depend on module ${dst.module} (no allowed pair; ${describe(e)} in ${e.from}).`,
        });
    }
    if (rules.publicEntry.noSelfImport && dst.module !== null && src.module === dst.module && publicLayers.has(dst.layer) && dst.path !== e.from)
      findings.push({
        ...at,
        ruleId: 'arch/pub/no-self-index',
        targetPath: dst.path,
        message: `${e.from} imports the public entry of its own module ${dst.module} (${describe(e)}).`,
      });

    // cycle graphs
    if (!e.typeOnly) firstEdge(runtimeNext, e.from, dst.path, e);
    if (src.module !== null && dst.module !== null && src.module !== dst.module) firstEdge(moduleNext, src.module, dst.module, e);
  }

  // cycles -----------------------------------------------------------------------------------------------------
  const cycles = (graph: Map<string, Map<string, ImportEdge>>, ruleId: RuleId, what: (cycle: string[]) => string) => {
    const next = (n: string) => [...(graph.get(n)?.keys() ?? [])].sort(compareStrings);
    const nodes = [...new Set([...graph.keys(), ...[...graph.values()].flatMap((m) => [...m.keys()])])].sort(compareStrings);
    for (const comp of stronglyConnected(nodes, next)) {
      const start = comp[0] as string;
      const selfLoop = graph.get(start)?.has(start) ?? false;
      if (comp.length < 2 && !selfLoop) continue;
      const cycle = cycleThrough(start, new Set(comp), next);
      const e = graph.get(start)?.get(cycle[1] ?? start) as ImportEdge;
      findings.push({
        ruleId,
        sourcePath: e.from,
        sourceRange: e.range,
        targetPath: null,
        edgeKind: e.kind,
        message: `${what(cycle)}${comp.length > cycle.length - 1 ? ` (strongly connected: ${comp.join(', ')})` : ''}.`,
      });
    }
  };
  cycles(runtimeNext, 'arch/cycle/runtime', (c) => `runtime import cycle: ${c.join(' -> ')}`);
  cycles(moduleNext, 'arch/cycle/module', (c) => `module dependency cycle: ${c.join(' -> ')}`);

  // composition roots ------------------------------------------------------------------------------------------
  const layersWithFiles = new Set([...inScope.values()].map((f) => f.layer));
  for (const root of [...roots].sort(compareStrings))
    if (!layersWithFiles.has(root))
      findings.push({ ruleId: 'arch/place/composition-root', sourcePath: null, sourceRange: null, targetPath: null, edgeKind: null, message: `no file matches the composition-root layer ${root}.` });

  // exceptions and status --------------------------------------------------------------------------------------
  const diagnostics: ArchitectureDiagnostic[] = findings.map((f) => {
    const nonWaivable = NON_WAIVABLE_GROUPS.includes(ruleGroup(f.ruleId));
    const exception = nonWaivable ? undefined : rules.exceptions.find((x) => x.rule === f.ruleId && x.from === f.sourcePath && x.to === f.targetPath);
    const base = { ...f, revision: extraction.revision };
    if (exception) return { ...base, severity: 'info', status: 'waived', exceptionId: exception.id, message: `${f.message} Waived by exception ${exception.id} until ${exception.expires}.` };
    return { ...base, severity: 'error', status: nonWaivable ? 'unknown' : 'violation' };
  });
  diagnostics.sort(compareDiagnostics);
  const unique = diagnostics.filter((d, i) => i === 0 || compareDiagnostics(d, diagnostics[i - 1] as ArchitectureDiagnostic) !== 0);

  // report -----------------------------------------------------------------------------------------------------
  const layers = new Map<string, Map<string | null, string[]>>();
  for (const f of [...inScope.values()].sort((a, b) => compareStrings(a.path, b.path))) {
    let byModule = layers.get(f.layer);
    if (!byModule) layers.set(f.layer, (byModule = new Map<string | null, string[]>()));
    byModule.set(f.module, [...(byModule.get(f.module) ?? []), f.path]);
  }
  const edges: ReportEdge[] = [...checked]
    .sort((a, b) => compareStrings(edgeKey(a), edgeKey(b)))
    .map((e) => ({ from: e.from, to: targetOf(e), kind: e.kind, typeOnly: e.typeOnly, specifier: e.specifier, line: e.range.startLine, resolution: e.resolution.status }));
  const count = (s: ArchitectureDiagnostic['status']) => unique.filter((d) => d.status === s).length;

  return {
    rulesVersion: rules.version,
    revision: extraction.revision,
    passed: count('violation') === 0 && count('unknown') === 0,
    summary: { filesInScope: inScope.size, edges: edges.length, violations: count('violation'), unknown: count('unknown'), waived: count('waived') },
    layers: [...layers.entries()]
      .sort(([a], [b]) => compareStrings(a, b))
      .map(([layer, byModule]) => ({
        layer,
        modules: [...byModule.entries()].sort(([a], [b]) => compareStrings(a ?? '', b ?? '')).map(([module, files]) => ({ module, files })),
      })),
    edges,
    diagnostics: unique,
    notEvaluated: [...NOT_EVALUATED_RULES],
  };
}

const pad = (n: number): string => String(n).padStart(8, '0');
const rangeKey = (r: SourceRange | null): string => (r ? [r.startLine, r.startColumn, r.endLine, r.endColumn].map(pad).join(':') : '');

function edgeKey(e: ImportEdge): string {
  return [e.from, rangeKey(e.range), e.kind, e.specifier ?? ''].join('\u0000');
}

const kindKey = (k: DependencyEdgeKind | null): string => k ?? '';

export function compareDiagnostics(a: ArchitectureDiagnostic, b: ArchitectureDiagnostic): number {
  return (
    compareStrings(a.sourcePath ?? '', b.sourcePath ?? '') ||
    compareStrings(rangeKey(a.sourceRange), rangeKey(b.sourceRange)) ||
    compareStrings(a.ruleId, b.ruleId) ||
    compareStrings(a.targetPath ?? '', b.targetPath ?? '') ||
    compareStrings(kindKey(a.edgeKind), kindKey(b.edgeKind)) ||
    compareStrings(a.message, b.message)
  );
}
