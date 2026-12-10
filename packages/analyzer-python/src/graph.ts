// The report as a graph-contract envelope (schemaVersion 1):
//
//   file(.py) --imports--> file(.py) | external(pypi)      Python import statements (importer -> imported)
//   file(openapi.json) --contains--> route                  one route node per OpenAPI operation (method + path)
//
// Only explicit declarations become elements: import statements, the operations of the committed openapi.json and
// the operations the generated client declares. Standard-library imports have no node kind in schemaVersion 1 and
// stay in the report. Dynamic imports are unknown edges (reason dynamic-expression); a module that is not found is
// an unresolved edge; nothing is inferred from strings (a URL literal in TypeScript is not a call of the service).
//
// Contract gap (reported as the info diagnostic `contract.gap`, never hidden): schemaVersion 1 has no edge kind from
// a TypeScript file to a route (`calls-procedure` ends at tRPC procedures only, and a new kind needs a new
// schemaVersion). The correspondence of a generated client with the contract is therefore shown on the route node:
// a matched operation lists the client's declaration in its `sources` next to the openapi.json declaration, and the
// report's `correspondences` list every operation (matched, only in openapi.json, only in the client). Operations
// whose method or path the route node cannot hold (TRACE, characters outside a route pattern) are reported the same
// way.
//
// File paths are graph text: a report file whose path the graph cannot show (`<`/`>`, surrounding spaces; analyzePython
// never reports one) is left out of the envelope with an `enumeration-incomplete` warning (partial), together with
// every edge, evidence and diagnostic source in it, so that the envelope stays valid and carries no markup.
import {
  canonicalizeEnvelope,
  HTTP_METHODS,
  makeEdgeId,
  makeNodeId,
  safeTextProblem,
  SCHEMA_VERSION,
  type Diagnostic,
  type Evidence,
  type GraphEdge,
  type GraphEnvelope,
  type GraphNode,
} from '@katastudio/graph-contract';
import type { AnalyzedFile, DiagnosticCode, PythonReport, SourceRef } from './types.ts';

export const ANALYZER_NAME = '@katastudio/analyzer-python';
export const ANALYZER_PACKAGE_VERSION = '0.0.0';
export const ANALYZER_VERSION = `${ANALYZER_NAME}@${ANALYZER_PACKAGE_VERSION}`;

const ROUTE_PATTERN = /^\/[A-Za-z0-9_\-./:*$[\]{}()?+~@!,;=%]*$/;
const SPECIFIER = /^[^\t\n\v\f\r<>"'`\\\s]+$/;

/** Diagnostics that say part of the input was not analyzed (they make the envelope partial). */
const INCOMPLETE: ReadonlySet<DiagnosticCode> = new Set<DiagnosticCode>([
  'parse-error',
  'file-skipped',
  'enumeration-incomplete',
  'revision-partial',
  'python.interpreter-unavailable',
  'python.version-differs',
  'contract.file-missing',
  'contract.openapi-invalid',
  'contract.openapi-unsupported',
  'contract.client-parse-error',
  'contract.client-unrecognized',
]);

export const fileNodeId = (path: string): string => makeNodeId({ kind: 'file', path });
export const routeNodeId = (openapi: string, method: string, pattern: string): string => makeNodeId({ kind: 'route', path: openapi, qualifiedName: `${method} ${pattern}` });
const externalId = (packageName: string): string => makeNodeId({ kind: 'external', ecosystem: 'pypi', packageName });

const evidence = (s: SourceRef, kind: Evidence['kind'], symbol?: string): Evidence => ({ path: s.path, range: s.range, kind, ...(symbol !== undefined ? { symbol } : {}) });

function languageOf(f: AnalyzedFile): 'python' | 'json' | 'typescript' | 'tsx' {
  if (f.role === 'python') return 'python';
  if (f.role === 'openapi') return 'json';
  return f.path.endsWith('.tsx') ? 'tsx' : 'typescript';
}

export function toPythonGraph(input: PythonReport): GraphEnvelope {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const diagnostics: Diagnostic[] = [];
  const gaps: { message: string; source: SourceRef | null; relatedIds: string[] }[] = [];
  const shown = (p: string): boolean => safeTextProblem(p) === null;
  const hidden = input.files.filter((f) => !shown(f.path));
  const report: PythonReport = { ...input, files: input.files.filter((f) => shown(f.path)) };
  if (hidden.length > 0)
    diagnostics.push({ code: 'enumeration-incomplete', severity: 'warning', message: `${String(hidden.length)} file(s) whose name cannot be shown in the graph (markup or surrounding spaces) were left out.`, evidence: [], relatedIds: [] });
  const status = new Map(report.files.map((f) => [f.path, f.status]));
  const safeSource = (s: SourceRef | null): SourceRef | null => (s && shown(s.path) ? s : null);

  for (const f of report.files) {
    if (f.role === 'python-project') continue;
    const id = fileNodeId(f.path);
    nodes.set(id, { id, kind: 'file', label: f.path, path: f.path, sources: [], attributes: { language: languageOf(f) } });
  }

  // imports ------------------------------------------------------------------------------------------------------
  const addEdge = (e: GraphEdge, typeOnly: boolean) => {
    const prev = edges.get(e.id);
    if (!prev) return void edges.set(e.id, e);
    for (const ev of e.evidence) if (!prev.evidence.some((p) => JSON.stringify(p) === JSON.stringify(ev))) prev.evidence.push(ev);
    const attrs = prev.attributes as { typeOnly: boolean | null };
    attrs.typeOnly = attrs.typeOnly === true && typeOnly;
  };
  for (const i of report.imports) {
    if (status.get(i.path) !== 'analyzed') continue;
    const from = fileNodeId(i.path);
    const specifier = i.specifier !== null && SPECIFIER.test(i.specifier) ? i.specifier : null;
    const attributes = { specifier, typeOnly: i.typeOnly, dynamic: i.form === 'dynamic' };
    const ev = [evidence(i.source, i.form === 'dynamic' ? 'dynamic-import' : 'import-declaration')];
    const t = i.target;
    if (t.status === 'resolved' && t.kind === 'file' && !shown(t.path)) continue;
    if (t.status === 'resolved' && t.kind === 'file' && status.get(t.path) !== 'analyzed') {
      // the imported file was not analyzed: the edge is not guessed (as analyzer-ts does for a file with syntax errors)
      const target = { specifier: specifier ?? '(module)' };
      const reason = status.get(t.path) === 'failed' ? ('parse-error' as const) : ('limit-exceeded' as const);
      addEdge({ id: makeEdgeId({ kind: 'imports', from, resolutionStatus: 'unknown', to: null, target }), kind: 'imports', from, resolutionStatus: 'unknown', to: null, target, reason, evidence: ev, attributes }, i.typeOnly);
    } else if (t.status === 'resolved') {
      let to: string;
      if (t.kind === 'file') to = fileNodeId(t.path);
      else {
        to = externalId(t.packageName);
        nodes.set(to, { id: to, kind: 'external', label: t.packageName, sources: [], attributes: { ecosystem: 'pypi', packageName: t.packageName } });
      }
      if (!nodes.has(to)) continue;
      addEdge({ id: makeEdgeId({ kind: 'imports', from, resolutionStatus: 'resolved', to }), kind: 'imports', from, resolutionStatus: 'resolved', to, evidence: ev, attributes }, i.typeOnly);
    } else if (t.status === 'ambiguous') {
      const target = { specifier: specifier ?? '(module)' };
      const candidates = t.candidates.map(fileNodeId).filter((c) => nodes.has(c));
      if (candidates.length < 2) continue;
      addEdge({ id: makeEdgeId({ kind: 'imports', from, resolutionStatus: 'ambiguous', to: null, target }), kind: 'imports', from, resolutionStatus: 'ambiguous', to: null, target, reason: 'multiple-candidates', candidates, evidence: ev, attributes }, i.typeOnly);
    } else if (t.status === 'unresolved') {
      const target = { specifier: specifier ?? '(module)' };
      addEdge({ id: makeEdgeId({ kind: 'imports', from, resolutionStatus: 'unresolved', to: null, target }), kind: 'imports', from, resolutionStatus: 'unresolved', to: null, target, reason: t.reason, evidence: ev, attributes }, i.typeOnly);
    } else {
      const symbol = i.form === 'dynamic' ? (i.callee ?? 'dynamic import') : t.reason === 'limit-exceeded' ? 'module not enumerated' : 'namespace package';
      const target = specifier !== null ? { specifier, symbol } : { symbol };
      addEdge({ id: makeEdgeId({ kind: 'imports', from, resolutionStatus: 'unknown', to: null, target }), kind: 'imports', from, resolutionStatus: 'unknown', to: null, target, reason: t.reason, evidence: ev, attributes }, i.typeOnly);
    }
  }

  // contracts ----------------------------------------------------------------------------------------------------
  for (const c of report.contracts) {
    if (!c.readable || status.get(c.openapi) !== 'analyzed') continue;
    const fid = fileNodeId(c.openapi);
    for (const o of c.operations) {
      if (!(HTTP_METHODS as readonly string[]).includes(o.method) || !ROUTE_PATTERN.test(o.pattern) || o.pattern.length > 512) {
        gaps.push({ message: `an operation of ${c.openapi} (${o.method}) has a method or path that a route node of graph schemaVersion 1 cannot hold; it is listed in the report only`, source: o.source, relatedIds: [] });
        continue;
      }
      const id = routeNodeId(c.openapi, o.method, o.pattern);
      const declarations = c.correspondences
        .filter((x) => x.status === 'matched' && x.method === o.method && x.pattern === o.pattern && x.declaration !== null && status.get(x.client) === 'analyzed')
        .map((x) => evidence(x.declaration as SourceRef, 'declaration', `${o.method} ${o.pattern}`));
      nodes.set(id, {
        id,
        kind: 'route',
        label: `${o.method} ${o.pattern}`,
        path: c.openapi,
        qualifiedName: `${o.method} ${o.pattern}`,
        sources: [evidence(o.source, 'declaration'), ...declarations].filter((e, i, all) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(e)) === i),
        attributes: { routeKind: 'http', method: o.method as (typeof HTTP_METHODS)[number], pattern: o.pattern },
      });
      edges.set(makeEdgeId({ kind: 'contains', from: fid, resolutionStatus: 'resolved', to: id }), {
        id: makeEdgeId({ kind: 'contains', from: fid, resolutionStatus: 'resolved', to: id }),
        kind: 'contains',
        from: fid,
        resolutionStatus: 'resolved',
        to: id,
        evidence: [evidence(o.source, 'declaration')],
        attributes: {},
      });
    }
    const matched = c.correspondences.filter((x) => x.status === 'matched').map((x) => routeNodeId(c.openapi, x.method, x.pattern)).filter((id) => nodes.has(id));
    if (c.clients.length > 0)
      gaps.push({
        message: `graph schemaVersion 1 has no edge kind from a TypeScript file to a route: the operations that ${c.clients.join(', ')} declare in agreement with ${c.openapi} list the client's declaration in the route's sources (the report lists every correspondence)`,
        source: null,
        relatedIds: [...new Set(matched)],
      });
  }

  // diagnostics --------------------------------------------------------------------------------------------------
  for (const g of gaps) diagnostics.push({ code: 'contract.gap', severity: 'info', message: g.message, evidence: g.source ? [evidence(g.source, 'declaration')] : [], relatedIds: g.relatedIds });
  for (const d of report.diagnostics) {
    const related: string[] = [];
    if (d.operation) {
      const id = routeNodeId(d.operation.openapi, d.operation.method, d.operation.pattern);
      if (nodes.has(id)) related.push(id);
    }
    const source = safeSource(d.source);
    diagnostics.push({ code: d.code, severity: d.severity, message: d.message, evidence: source ? [evidence(source, 'declaration')] : [], relatedIds: related });
  }

  const count = (s: string) => report.files.filter((f) => f.status === s).length;
  const incomplete = hidden.length > 0 || report.files.some((f) => f.status !== 'analyzed') || report.diagnostics.some((d) => d.severity !== 'info' && INCOMPLETE.has(d.code));
  return canonicalizeEnvelope({
    schemaVersion: SCHEMA_VERSION,
    analyzerVersion: ANALYZER_VERSION,
    revision: report.revision,
    verifiedRevision: null,
    status: incomplete ? 'partial' : 'complete',
    stale: false,
    coverage: { filesTotal: report.files.length, filesAnalyzed: count('analyzed'), filesFailed: count('failed'), filesSkipped: count('skipped') },
    files: report.files.map((f) => ({ path: f.path, status: f.status, lineCount: f.status === 'skipped' ? null : f.lineCount })),
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    diagnostics,
  });
}
