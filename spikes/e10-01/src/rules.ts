// A static, data-only rule set (rules/<option>.json) and its checker. The rule format is the spike's own
// (E10-03 defines the real rules.json); it is deliberately small so that the size of each option's rule set
// can be compared. Every rule is decided from the import graph alone: element classification by path
// pattern, an allow table between element types, allowed external packages per type, allowed context pairs,
// public entries of a context, and cycles.
import type { Edge, Project } from './project.ts';

export interface RuleSet {
  readonly option: string;
  /** first match wins. `{context}` captures one path segment (or a file stem with `.ts`). */
  readonly elements: readonly { readonly type: string; readonly pattern: string }[];
  /** file stem or directory name -> context, when the path does not spell the context (C: `bookings.ts`) */
  readonly contextMap?: Readonly<Record<string, string>>;
  /** from type -> types it may import at runtime (itself is always allowed) */
  readonly allow: Readonly<Record<string, readonly string[]>>;
  /** from type -> additional types it may import with `import type` only */
  readonly allowTypeOnly?: Readonly<Record<string, readonly string[]>>;
  /** from type -> external packages it may import (`node:*` builtins are listed explicitly) */
  readonly externals: Readonly<Record<string, readonly string[]>>;
  /** allowed context dependencies `from -> to`; any other cross-context edge is a violation */
  readonly contextPairs: readonly (readonly [string, string])[];
  /** when present, a cross-context edge must land on one of these element types (the context's public entry) */
  readonly publicTypes?: readonly string[];
  /** element types that must not be imported from inside their own context (a module importing its own barrel) */
  readonly noSelfPublic?: boolean;
  /** element types that are composition roots (may import everything inside the project) */
  readonly compositionRoots?: readonly string[];
  /** roles used by the chain extractor: role -> element types */
  readonly roles: Readonly<Record<string, readonly string[]>>;
}

export interface Classified {
  readonly type: string;
  readonly context: string | null;
}

export interface Violation {
  readonly rule: 'unclassified' | 'unresolved' | 'layer' | 'external' | 'context' | 'private-import' | 'cycle';
  readonly from: string;
  readonly to: string | null;
  readonly line: number;
  readonly detail: string;
}

const esc = (s: string) => s.replace(/[.+^$()|[\]\\]/g, '\\$&');

function compile(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; ) {
    if (pattern.startsWith('{context}', i)) {
      re += '(?<context>[^/]+?)';
      i += '{context}'.length;
    } else if (pattern.startsWith('**/', i)) {
      re += '(?:.*/)?';
      i += 3;
    } else if (pattern.startsWith('**', i)) {
      re += '.*';
      i += 2;
    } else if (pattern[i] === '*') {
      re += '[^/]*';
      i += 1;
    } else {
      re += esc(pattern[i]!);
      i += 1;
    }
  }
  return new RegExp(`^${re}$`);
}

export function classifier(rules: RuleSet): (file: string) => Classified | null {
  const compiled = rules.elements.map((e) => ({ type: e.type, re: compile(e.pattern) }));
  return (file) => {
    for (const c of compiled) {
      const m = c.re.exec(file);
      if (m) {
        const raw = m.groups?.['context'] ?? null;
        return { type: c.type, context: raw === null ? null : (rules.contextMap?.[raw] ?? raw) };
      }
    }
    return null;
  };
}

/** Tarjan SCC over the given edges; returns the strongly connected components with more than one node. */
export function cycles(nodes: readonly string[], edges: readonly (readonly [string, string])[]): string[][] {
  const adj = new Map<string, string[]>(nodes.map((n) => [n, []]));
  for (const [a, b] of edges) if (a !== b) adj.get(a)?.push(b);
  for (const l of adj.values()) l.sort();
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const out: string[][] = [];
  const strong = (v: string) => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    on.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!idx.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        on.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) out.push(comp.sort());
    }
  };
  for (const n of [...nodes].sort()) if (!idx.has(n)) strong(n);
  return out.sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
}

export interface CheckResult {
  readonly violations: readonly Violation[];
  readonly classified: Readonly<Record<string, Classified | null>>;
  readonly fileCycles: readonly string[][];
  readonly contextCycles: readonly string[][];
}

export function check(project: Pick<Project, 'files' | 'edges'>, rules: RuleSet): CheckResult {
  const classify = classifier(rules);
  const classified: Record<string, Classified | null> = {};
  const v: Violation[] = [];
  for (const f of project.files) {
    classified[f] = classify(f);
    if (!classified[f]) v.push({ rule: 'unclassified', from: f, to: null, line: 0, detail: 'no element pattern matches' });
  }
  const pairs = new Set(rules.contextPairs.map(([a, b]) => `${a}->${b}`));
  const roots = new Set(rules.compositionRoots ?? []);
  const publicTypes = rules.publicTypes ? new Set(rules.publicTypes) : null;

  for (const e of project.edges) {
    const src = classified[e.from];
    if (!src) continue;
    if (e.to === null) {
      v.push({ rule: 'unresolved', from: e.from, to: null, line: e.line, detail: `${e.kind} ${e.specifier}` });
      continue;
    }
    if (e.to.startsWith('external:')) {
      const pkg = e.to.slice('external:'.length);
      if (!(rules.externals[src.type] ?? []).includes(pkg))
        v.push({ rule: 'external', from: e.from, to: e.to, line: e.line, detail: `${src.type} may not import ${pkg}` });
      continue;
    }
    const dst = classified[e.to] ?? classify(e.to);
    if (!dst) {
      v.push({ rule: 'unclassified', from: e.from, to: e.to, line: e.line, detail: 'target not classified' });
      continue;
    }
    if (!roots.has(src.type) && src.type !== dst.type) {
      const ok = (rules.allow[src.type] ?? []).includes(dst.type) || (e.typeOnly && (rules.allowTypeOnly?.[src.type] ?? []).includes(dst.type));
      if (!ok)
        v.push({ rule: 'layer', from: e.from, to: e.to, line: e.line, detail: `${src.type} -> ${dst.type}${e.typeOnly ? ' (type-only)' : ''}` });
    }
    if (!roots.has(src.type) && src.context && dst.context && src.context !== dst.context) {
      if (!pairs.has(`${src.context}->${dst.context}`))
        v.push({ rule: 'context', from: e.from, to: e.to, line: e.line, detail: `context ${src.context} -> ${dst.context} not allowed` });
      else if (publicTypes && !publicTypes.has(dst.type))
        v.push({ rule: 'private-import', from: e.from, to: e.to, line: e.line, detail: `${dst.context}: ${dst.type} is not a public entry` });
    }
    if (rules.noSelfPublic && publicTypes && src.context && src.context === dst.context && publicTypes.has(dst.type) && !publicTypes.has(src.type))
      v.push({ rule: 'private-import', from: e.from, to: e.to, line: e.line, detail: `${src.context}: imports its own public entry` });
  }

  const internal = project.edges.filter((e) => e.to && !e.to.startsWith('external:')) as (Edge & { to: string })[];
  const fileCycles = cycles(project.files, internal.filter((e) => !e.typeOnly).map((e) => [e.from, e.to] as const));
  for (const c of fileCycles) v.push({ rule: 'cycle', from: c[0]!, to: null, line: 0, detail: `runtime import cycle: ${c.join(' , ')}` });
  const ctxEdges: [string, string][] = [];
  for (const e of internal) {
    const a = classified[e.from]?.context;
    const b = classified[e.to]?.context;
    if (a && b && a !== b && !roots.has(classified[e.from]!.type)) ctxEdges.push([a, b]);
  }
  const ctxNodes = [...new Set(ctxEdges.flat())];
  const contextCycles = cycles(ctxNodes, ctxEdges);
  for (const c of contextCycles) v.push({ rule: 'cycle', from: c[0]!, to: null, line: 0, detail: `context cycle: ${c.join(' , ')}` });

  v.sort((a, b) => `${a.rule}|${a.from}|${a.line}|${a.to}`.localeCompare(`${b.rule}|${b.from}|${b.line}|${b.to}`));
  return { violations: v, classified, fileCycles, contextCycles };
}

/** Rule-set size: every pattern, allow entry, external entry, context pair, map entry and public type counts 1. */
export function ruleSize(r: RuleSet): Record<string, number> {
  const sum = (o: Readonly<Record<string, readonly unknown[]>> | undefined) => Object.values(o ?? {}).reduce((n, l) => n + l.length, 0);
  const parts = {
    elementPatterns: r.elements.length,
    elementTypes: new Set(r.elements.map((e) => e.type)).size,
    allowEntries: sum(r.allow) + sum(r.allowTypeOnly),
    externalEntries: sum(r.externals),
    contextPairs: r.contextPairs.length,
    contextMapEntries: Object.keys(r.contextMap ?? {}).length,
    publicTypes: r.publicTypes?.length ?? 0,
  };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0) - parts.elementTypes };
}
