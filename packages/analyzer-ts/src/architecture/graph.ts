// The extraction as a graph-contract envelope (schemaVersion 1): file and external nodes, `imports` / `re-exports`
// edges with resolutionStatus, and diagnostics for files that could not be analyzed. Occurrences of the same
// (kind, from, to) are merged into one edge with one evidence per occurrence; typeOnly / dynamic are true only when
// every merged occurrence is (graph-contract EDGE_ATTRIBUTE_SCHEMAS).
//
// Contract gaps (reported, never hidden): schemaVersion 1 has no node kind for `node:` builtins and requires npm
// package names to match NPM_PACKAGE_NAME, so such imports become `unknown` edges (reason unsupported-syntax) with
// the specifier as target. The architecture report (evaluate.ts) still checks them by name.
import {
  canonicalizeEnvelope,
  makeEdgeId,
  makeNodeId,
  NPM_PACKAGE_NAME,
  SCHEMA_VERSION,
  type Diagnostic,
  type Evidence,
  type GraphEdge,
  type GraphEnvelope,
  type GraphNode,
} from '@katastudio/graph-contract';
import type { DependencyEdgeKind } from '@katastudio/graph-contract';
import type { Extraction, ImportEdge } from './types.ts';

export const ANALYZER_NAME = '@katastudio/analyzer-ts';
export const ANALYZER_PACKAGE_VERSION = '0.0.0';
export const ANALYZER_VERSION = `${ANALYZER_NAME}@${ANALYZER_PACKAGE_VERSION}`;

type Language = Extract<GraphNode, { kind: 'file' }>['attributes']['language'];

export function languageOf(path: string): Language {
  const ext = /\.[^./]+$/.exec(path)?.[0]?.toLowerCase() ?? '';
  if (['.ts', '.mts', '.cts'].includes(ext)) return 'typescript';
  if (ext === '.tsx') return 'tsx';
  if (['.js', '.mjs', '.cjs'].includes(ext)) return 'javascript';
  if (ext === '.jsx') return 'jsx';
  if (ext === '.css') return 'css';
  if (ext === '.json') return 'json';
  if (['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.ico'].includes(ext)) return 'image';
  if (ext === '.md') return 'markdown';
  if (ext === '.sql') return 'sql';
  return 'other';
}

const EVIDENCE_KIND: Record<DependencyEdgeKind, Evidence['kind']> = {
  import: 'import-declaration',
  reexport: 'export-declaration',
  dynamic: 'dynamic-import',
  require: 'require-call',
  'import-type': 'type-reference',
  'jsdoc-import': 'import-declaration',
  reference: 'import-declaration',
};

const fileId = (path: string): string => makeNodeId({ kind: 'file', path });

interface Building {
  edge: GraphEdge;
  allTypeOnly: boolean;
  allDynamic: boolean;
}

/** Builds a valid, canonical GraphEnvelope from an extraction (validate it with graph-contract's validateEnvelope). */
export function toImportGraph(extraction: Extraction): GraphEnvelope {
  const nodes = new Map<string, GraphNode>();
  for (const f of extraction.files)
    nodes.set(fileId(f.path), { id: fileId(f.path), kind: 'file', label: f.path, path: f.path, sources: [], attributes: { language: languageOf(f.path) } });

  const edges = new Map<string, Building>();
  const add = (e: ImportEdge) => {
    const kind = e.kind === 'reexport' ? 're-exports' : 'imports';
    const from = fileId(e.from);
    const evidence: Evidence = { path: e.from, range: e.range, kind: EVIDENCE_KIND[e.kind] };
    const specifier = e.specifier;
    let resolved: { to: string } | { status: 'unresolved' | 'unknown'; reason: string };
    const res = e.resolution;
    if (res.status === 'resolved') {
      const t = res.target;
      if (t.type === 'file') resolved = { to: fileId(t.path) };
      else if (t.packageName.startsWith('node:') || !NPM_PACKAGE_NAME.test(t.packageName)) resolved = { status: 'unknown', reason: 'unsupported-syntax' };
      else if (!t.installed) resolved = { status: 'unresolved', reason: 'package-not-installed' };
      else {
        const id = makeNodeId({ kind: 'external', ecosystem: 'npm', packageName: t.packageName });
        nodes.set(id, { id, kind: 'external', label: t.packageName, sources: [], attributes: { ecosystem: 'npm', packageName: t.packageName } });
        resolved = { to: id };
      }
    } else resolved = { status: res.status, reason: res.reason };

    const target = specifier === null ? { symbol: e.kind === 'dynamic' ? 'import()' : 'require()' } : { specifier };
    const base = 'to' in resolved
      ? { kind, from, resolutionStatus: 'resolved' as const, to: resolved.to }
      : { kind, from, resolutionStatus: resolved.status, to: null, target, reason: resolved.reason };
    const id = makeEdgeId(base);
    const prev = edges.get(id);
    if (prev) {
      prev.edge.evidence.push(evidence);
      prev.allTypeOnly &&= e.typeOnly;
      prev.allDynamic &&= e.kind === 'dynamic';
      return;
    }
    const attributes = kind === 're-exports' ? { specifier: specifier ?? '' } : { specifier, dynamic: false };
    edges.set(id, { edge: { ...base, id, evidence: [evidence], attributes } as GraphEdge, allTypeOnly: e.typeOnly, allDynamic: e.kind === 'dynamic' });
  };
  for (const e of extraction.edges) add(e);

  const finalEdges: GraphEdge[] = [...edges.values()].map(({ edge, allTypeOnly, allDynamic }) => ({
    ...edge,
    attributes: edge.kind === 're-exports' ? { ...edge.attributes, typeOnly: allTypeOnly } : { ...edge.attributes, typeOnly: allTypeOnly, dynamic: allDynamic },
  }));

  const diagnostics: Diagnostic[] = [];
  for (const f of extraction.files) {
    if (f.status === 'failed' && f.error)
      diagnostics.push({ code: 'parse-error', severity: 'error', message: `${f.path}: ${f.error.message}`, evidence: [{ path: f.path, range: f.error.range, kind: 'declaration' }], relatedIds: [fileId(f.path)] });
    else if (f.status === 'skipped' && (f.reason === 'huge' || f.reason === 'symlink' || f.reason === 'binary' || f.reason === 'unreadable'))
      diagnostics.push({ code: 'file-skipped', severity: 'warning', message: `${f.path} was not analyzed (${f.reason}).`, evidence: [], relatedIds: [fileId(f.path)] });
  }
  if (extraction.revisionPartial)
    diagnostics.push({ code: 'revision-partial', severity: 'warning', message: 'the revision hash does not cover the whole input (limits, unreadable files or a change while hashing).', evidence: [], relatedIds: [] });

  const count = (s: string) => extraction.files.filter((f) => f.status === s).length;
  const partial = diagnostics.some((d) => d.severity !== 'info');
  return canonicalizeEnvelope({
    schemaVersion: SCHEMA_VERSION,
    analyzerVersion: ANALYZER_VERSION,
    revision: extraction.revision,
    verifiedRevision: null,
    status: partial ? 'partial' : 'complete',
    stale: false,
    coverage: { filesTotal: extraction.files.length, filesAnalyzed: count('analyzed'), filesFailed: count('failed'), filesSkipped: count('skipped') },
    files: extraction.files.map((f) => ({ path: f.path, status: f.status, lineCount: f.status === 'skipped' ? null : f.lineCount })),
    nodes: [...nodes.values()],
    edges: finalEdges,
    diagnostics,
  });
}
