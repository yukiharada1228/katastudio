// The schema report as a graph-contract envelope (schemaVersion 1):
//
//   file --contains--> db-table --contains--> db-column
//   db-column --foreign-key--> db-column      physical FK, child -> parent, one edge per column pair
//   db-table  --relation-->    db-table       logical relation (relations() / defineRelations()), owner -> target
//
// Column attributes are the effective ones: primaryKey is true for a column-level `.primaryKey()` and for every
// column of a table-level primary key; unique is true only when a single-column unique constraint or non-partial
// unique index covers the column (a column of a composite unique is not unique by itself); notNull is what drizzle
// declares (`.notNull()`, `.primaryKey()`). A value that the analyzer could not establish is null, never guessed:
// a column with unknown modifiers has null notNull/primaryKey/unique, and a table whose constraints could not all
// be read gives null instead of false for primaryKey/unique.
//
// Contract gaps (reported as `db.contract-gap`, never hidden): schemaVersion 1 has no constraint node, so a composite
// FK is several foreign-key edges that share constraintName (null when drizzle derives the name) and composite
// primary keys and uniques keep their column order only in the schema report. One relation edge exists per
// (owner, target) pair; when several relations of different kinds or names join the same pair, the edge carries the
// first one (by key) and a warning says so. Table and column names that are not SQL identifiers cannot be nodes.
import {
  canonicalizeEnvelope,
  makeEdgeId,
  makeNodeId,
  SCHEMA_VERSION,
  type Diagnostic,
  type Evidence,
  type GraphEdge,
  type GraphEnvelope,
  type GraphNode,
} from '@katastudio/graph-contract';
import type { DbColumn, DbSchemaReport, DbTable, SourceRef } from './types.ts';

export const ANALYZER_NAME = '@katastudio/analyzer-db';
export const ANALYZER_PACKAGE_VERSION = '0.0.0';
export const ANALYZER_VERSION = `${ANALYZER_NAME}@${ANALYZER_PACKAGE_VERSION}`;

const SQL_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_$]*$/;
const SQL_TYPE = /^[A-Za-z][A-Za-z0-9_]*(?: [A-Za-z][A-Za-z0-9_]*)*(?:\([0-9]+(?:, ?[0-9]+)?\))?$/;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export const tableNodeId = (path: string, variable: string): string => makeNodeId({ kind: 'db-table', path, qualifiedName: variable });
export const columnNodeId = (path: string, variable: string, key: string): string => makeNodeId({ kind: 'db-column', path, qualifiedName: `${variable}.${key}` });
const fileId = (path: string): string => makeNodeId({ kind: 'file', path });

const evidence = (s: SourceRef, symbol?: string): Evidence => ({ path: s.path, range: s.range, kind: 'schema-declaration', ...(symbol !== undefined ? { symbol } : {}) });

/** Effective column attributes (see the header). */
export function columnAttributes(t: DbTable, c: DbColumn): { notNull: boolean | null; primaryKey: boolean | null; unique: boolean | null } {
  if (c.unknownModifiers.length) return { notNull: null, primaryKey: null, unique: null };
  const inPk = t.primaryKeys.some((p) => p.columns.includes(c.key));
  const unique = t.uniques.some((u) => !u.partial && u.columns.length === 1 && u.columns[0] === c.key);
  return {
    notNull: c.notNull,
    primaryKey: inPk ? true : t.constraintsComplete ? false : null,
    unique: unique ? true : t.constraintsComplete ? false : null,
  };
}

export function toDbGraph(report: DbSchemaReport): GraphEnvelope {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const diagnostics: Diagnostic[] = [];
  const gap = (message: string, at: SourceRef | null, severity: Diagnostic['severity'] = 'warning', relatedIds: string[] = []) =>
    diagnostics.push({ code: 'db.contract-gap', severity, message, evidence: at ? [evidence(at)] : [], relatedIds });
  const addEdge = (e: GraphEdge) => {
    const prev = edges.get(e.id);
    if (!prev) return edges.set(e.id, e);
    for (const ev of e.evidence) if (!prev.evidence.some((p) => JSON.stringify(p) === JSON.stringify(ev))) prev.evidence.push(ev);
    return edges;
  };

  if (!report.failed) {
    for (const t of report.tables) {
      if (!SQL_IDENTIFIER.test(t.tableName)) {
        gap(`table ${IDENTIFIER.test(t.variable) ? t.variable : '(non-identifier)'} has a name that is not an SQL identifier; graph schemaVersion 1 cannot show it`, t.source);
        continue;
      }
      const fid = fileId(t.source.path);
      nodes.set(fid, { id: fid, kind: 'file', label: t.source.path, path: t.source.path, sources: [], attributes: { language: t.source.path.endsWith('.tsx') ? 'tsx' : 'typescript' } });
      const tid = tableNodeId(t.source.path, t.variable);
      nodes.set(tid, { id: tid, kind: 'db-table', label: t.tableName, path: t.source.path, qualifiedName: t.variable, sources: [evidence(t.source)], attributes: { tableName: t.tableName, dialect: 'sqlite' } });
      addEdge({ id: makeEdgeId({ kind: 'contains', from: fid, resolutionStatus: 'resolved', to: tid }), kind: 'contains', from: fid, resolutionStatus: 'resolved', to: tid, evidence: [evidence(t.source)], attributes: {} });
      for (const c of t.columns) {
        if (!SQL_IDENTIFIER.test(c.columnName)) {
          gap(`column ${IDENTIFIER.test(c.key) ? c.key : '(non-identifier)'} of ${t.variable} has a name that is not an SQL identifier; graph schemaVersion 1 cannot show it`, c.source, 'warning', [tid]);
          continue;
        }
        const cid = columnNodeId(t.source.path, t.variable, c.key);
        nodes.set(cid, {
          id: cid,
          kind: 'db-column',
          label: `${t.tableName}.${c.columnName}`,
          path: t.source.path,
          qualifiedName: `${t.variable}.${c.key}`,
          sources: [evidence(c.source)],
          attributes: { columnName: c.columnName, dataType: c.dataType !== null && SQL_TYPE.test(c.dataType) ? c.dataType : null, ...columnAttributes(t, c) },
        });
        addEdge({ id: makeEdgeId({ kind: 'contains', from: tid, resolutionStatus: 'resolved', to: cid }), kind: 'contains', from: tid, resolutionStatus: 'resolved', to: cid, evidence: [evidence(c.source)], attributes: {} });
      }
    }

    // physical foreign keys
    for (const t of report.tables) {
      for (const fk of t.foreignKeys) {
        const constraintName = fk.name !== null && SQL_IDENTIFIER.test(fk.name) ? fk.name : null;
        const attributes = { constraintName, onDelete: fk.onDelete };
        fk.columns.forEach((key, i) => {
          const from = columnNodeId(t.source.path, t.variable, key);
          if (!nodes.has(from)) return;
          const tg = fk.target;
          if (tg.status === 'resolved') {
            const toKey = tg.columns[i] as string;
            const to = columnNodeId(tg.table.path, tg.table.variable, toKey);
            if (!nodes.has(to)) return gap(`a foreign key of ${t.variable} refers to a column that graph schemaVersion 1 cannot show`, fk.source, 'warning', [from]);
            addEdge({ id: makeEdgeId({ kind: 'foreign-key', from, resolutionStatus: 'resolved', to }), kind: 'foreign-key', from, resolutionStatus: 'resolved', to, evidence: [evidence(fk.source, `${tg.table.variable}.${toKey}`)], attributes });
          } else {
            const target = { symbol: tg.text };
            const reason = tg.status === 'unresolved' ? ('symbol-not-found' as const) : ('unsupported-syntax' as const);
            const id = makeEdgeId({ kind: 'foreign-key', from, resolutionStatus: tg.status, to: null, target });
            addEdge(
              tg.status === 'unresolved'
                ? { id, kind: 'foreign-key', from, resolutionStatus: 'unresolved', to: null, target, reason: 'symbol-not-found', evidence: [evidence(fk.source)], attributes }
                : { id, kind: 'foreign-key', from, resolutionStatus: 'unknown', to: null, target, reason: reason as 'unsupported-syntax', evidence: [evidence(fk.source)], attributes },
            );
          }
        });
      }
    }

    // logical relations
    const groups = new Map<string, { edge: GraphEdge; kinds: Set<string>; names: Set<string> }>();
    for (const r of report.relations) {
      const from = tableNodeId(r.owner.path, r.owner.variable);
      if (!nodes.has(from)) continue;
      const relationName = r.relationName !== null && IDENTIFIER.test(r.relationName) ? r.relationName : null;
      const attributes = { relationKind: r.relationKind, relationName };
      const ev = evidence(r.source, `${r.owner.variable}.${r.key}`);
      let edge: GraphEdge;
      if (r.target && nodes.has(tableNodeId(r.target.path, r.target.variable))) {
        const to = tableNodeId(r.target.path, r.target.variable);
        edge = { id: makeEdgeId({ kind: 'relation', from, resolutionStatus: 'resolved', to }), kind: 'relation', from, resolutionStatus: 'resolved', to, evidence: [ev], attributes };
      } else {
        const target = { symbol: `${r.owner.variable}.${r.key}` };
        edge = { id: makeEdgeId({ kind: 'relation', from, resolutionStatus: 'unknown', to: null, target }), kind: 'relation', from, resolutionStatus: 'unknown', to: null, target, reason: 'unsupported-syntax', evidence: [ev], attributes };
      }
      const g = groups.get(edge.id);
      if (!g) groups.set(edge.id, { edge, kinds: new Set([r.relationKind]), names: new Set([String(relationName)]) });
      else {
        g.edge.evidence.push(ev);
        g.kinds.add(r.relationKind);
        g.names.add(String(relationName));
      }
    }
    for (const g of groups.values()) {
      edges.set(g.edge.id, g.edge);
      if (g.kinds.size > 1 || g.names.size > 1)
        gap('several relations of different kinds or names join the same two tables; graph schemaVersion 1 has one relation edge per pair, which shows the first one (the schema report lists all)', null, 'warning', [g.edge.id]);
    }
  }

  const known = (id: string) => nodes.has(id) || edges.has(id);
  for (const d of report.diagnostics) {
    const related: string[] = [];
    if (d.table) {
      const tid = tableNodeId(d.table.path, d.table.variable);
      if (known(tid)) related.push(tid);
      if (d.column !== null) {
        const cid = columnNodeId(d.table.path, d.table.variable, d.column);
        if (known(cid)) related.push(cid);
      }
    }
    diagnostics.push({
      code: d.code,
      severity: d.severity,
      message: d.message,
      evidence: d.source ? [{ path: d.source.path, range: d.source.range, kind: d.code === 'parse-error' ? 'declaration' : 'schema-declaration' }] : [],
      relatedIds: related,
    });
  }
  if (report.failed)
    diagnostics.push({ code: 'db.schema-failed', severity: 'error', message: 'a file that imports drizzle-orm has syntax errors; the schema is not reported (the last good result is kept, marked stale).', evidence: [], relatedIds: [] });

  const count = (s: string) => report.files.filter((f) => f.status === s).length;
  const hasError = diagnostics.some((d) => d.severity === 'error');
  const partial = diagnostics.some((d) => d.severity !== 'info');
  return canonicalizeEnvelope({
    schemaVersion: SCHEMA_VERSION,
    analyzerVersion: ANALYZER_VERSION,
    revision: report.revision,
    verifiedRevision: null,
    status: report.failed && hasError ? 'failed' : partial ? 'partial' : 'complete',
    stale: false,
    coverage: { filesTotal: report.files.length, filesAnalyzed: count('analyzed'), filesFailed: count('failed'), filesSkipped: count('skipped') },
    files: report.files.map((f) => ({ path: f.path, status: f.status, lineCount: f.status === 'skipped' ? null : f.lineCount })),
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    diagnostics,
  });
}
