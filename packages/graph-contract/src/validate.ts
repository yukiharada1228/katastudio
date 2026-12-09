// validateEnvelope: the Zod schemas plus the cross-element rules of §10 / §29.10.
import type { core } from 'zod';
import { canonicalizeEnvelope, compareStrings, diagnosticKey, evidenceKey } from './canonical.ts';
import { SYMBOL_DECLARATION_SPACE, makeEdgeId, makeNodeId } from './ids.ts';
import { ISSUE_CODES, type ContractIssue, type IssueCode } from './issues.ts';
import { EDGE_DIRECTIONS, GraphEnvelopeSchema, type Evidence, type GraphEnvelope, type GraphNode, type NodeKind } from './schema.ts';
import { SUPPORTED_SCHEMA_VERSIONS } from './version.ts';

export type ValidationResult = { ok: true; envelope: GraphEnvelope } | { ok: false; issues: ContractIssue[] };

const toPath = (p: readonly PropertyKey[]): (string | number)[] => p.map((k) => (typeof k === 'number' ? k : String(k)));

function codeOfZodIssue(issue: core.$ZodIssue): IssueCode {
  if (issue.code === 'custom') {
    const reason = (issue.params as { reason?: unknown } | undefined)?.reason;
    if (typeof reason === 'string' && (ISSUE_CODES as readonly string[]).includes(reason)) return reason as IssueCode;
    return 'schema';
  }
  if (issue.code === 'unrecognized_keys') return 'unknown-field';
  if (issue.code === 'invalid_union' && (issue as { discriminator?: string }).discriminator === 'kind') return 'unknown-kind';
  const last = issue.path[issue.path.length - 1];
  if (issue.code === 'invalid_value' && last === 'kind') return 'unknown-kind';
  // to/reason/candidates that do not fit the edge's resolutionStatus
  if (issue.path[0] === 'edges' && issue.path.length === 3 && (last === 'to' || last === 'reason' || last === 'candidates' || last === 'target'))
    return 'resolution-inconsistent';
  return 'schema';
}

/** The node ID the stable ID rules derive from a node's fields. */
export function expectedNodeId(n: GraphNode): string {
  if (n.kind === 'external') return makeNodeId({ kind: 'external', ecosystem: n.attributes.ecosystem, packageName: n.attributes.packageName });
  if (n.kind === 'file') return makeNodeId({ kind: 'file', path: n.path });
  if (n.kind === 'symbol')
    return makeNodeId({ kind: 'symbol', path: n.path, qualifiedName: n.qualifiedName, space: SYMBOL_DECLARATION_SPACE[n.attributes.symbolKind] });
  return makeNodeId({ kind: n.kind, path: n.path, qualifiedName: n.qualifiedName });
}

/**
 * The key under which two node IDs count as a case-only collision. Only the parts that name something on a
 * case-insensitive file system are folded: the path (and the external package, as PyPI names are case-insensitive).
 * Qualified names stay case-sensitive because TypeScript/Python identifiers are (`User` and `user` are different).
 */
function caseFoldKey(n: GraphNode): string {
  if (n.kind === 'external') return n.id.toLowerCase();
  if (n.kind === 'file') return `file:${n.path.toLowerCase()}`;
  const space = n.kind === 'symbol' ? SYMBOL_DECLARATION_SPACE[n.attributes.symbolKind] : '';
  return [n.kind, n.path.toLowerCase(), n.qualifiedName, space].join('\u0000');
}

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    x !== null && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => compareStrings(a, b)))
      : x,
  );

/**
 * Validates an untrusted value as a GraphEnvelope. Returns the parsed envelope, or every issue found with a code and
 * the JSON path. Structural problems are reported first; cross-element rules run only on a structurally valid value.
 */
export function validateEnvelope(input: unknown): ValidationResult {
  if (input !== null && typeof input === 'object' && 'schemaVersion' in input) {
    const v = (input).schemaVersion;
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(v as number))
      return {
        ok: false,
        issues: [{ code: 'unsupported-schema-version', path: ['schemaVersion'], message: `schemaVersion ${JSON.stringify(v)} is not supported (supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')})` }],
      };
  }
  const parsed = GraphEnvelopeSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, issues: parsed.error.issues.map((i) => ({ code: codeOfZodIssue(i), path: toPath(i.path), message: i.message })) };
  const env = parsed.data;
  const issues = checkSemantics(env);
  return issues.length ? { ok: false, issues } : { ok: true, envelope: env };
}

function checkSemantics(env: GraphEnvelope): ContractIssue[] {
  const issues: ContractIssue[] = [];
  const add = (code: IssueCode, path: (string | number)[], message: string) => issues.push({ code, path, message });

  // files ------------------------------------------------------------------------------------------------------
  const files = new Map<string, GraphEnvelope['files'][number]>();
  const lowerPaths = new Map<string, string>();
  env.files.forEach((f, i) => {
    if (files.has(f.path)) add('duplicate-file', ['files', i, 'path'], `file ${f.path} is listed twice`);
    files.set(f.path, f);
    const lower = f.path.toLowerCase();
    const other = lowerPaths.get(lower);
    if (other !== undefined && other !== f.path) add('id-case-collision', ['files', i, 'path'], `${f.path} and ${other} differ only by case`);
    lowerPaths.set(lower, f.path);
  });

  const count = (s: string) => env.files.filter((f) => f.status === s).length;
  const expected = { filesTotal: env.files.length, filesAnalyzed: count('analyzed'), filesFailed: count('failed'), filesSkipped: count('skipped') };
  for (const [k, v] of Object.entries(expected))
    if (env.coverage[k as keyof typeof expected] !== v)
      add('coverage-mismatch', ['coverage', k], `coverage.${k} is ${env.coverage[k as keyof typeof expected]}, files say ${v}`);

  const checkEvidence = (list: readonly Evidence[], path: (string | number)[], allowUnanalyzed: boolean) => {
    const seen = new Set<string>();
    list.forEach((e, i) => {
      const key = evidenceKey(e);
      if (seen.has(key)) add('duplicate-evidence', [...path, i], 'the same evidence appears twice');
      seen.add(key);
      const f = files.get(e.path);
      if (!f) return add('unknown-file', [...path, i, 'path'], `${e.path} is not in files`);
      if (!allowUnanalyzed && f.status !== 'analyzed') add('file-not-analyzed', [...path, i, 'path'], `${e.path} was not analyzed (${f.status})`);
      if (f.lineCount === null) add('line-out-of-range', [...path, i, 'range'], `${e.path} has no line count`);
      else if (e.range.endLine > f.lineCount)
        add('line-out-of-range', [...path, i, 'range', 'endLine'], `line ${e.range.endLine} is beyond ${e.path} (${f.lineCount} lines)`);
    });
  };

  // nodes ------------------------------------------------------------------------------------------------------
  const nodes = new Map<string, { node: GraphNode; index: number }>();
  const lowerIds = new Map<string, string>();
  env.nodes.forEach((n, i) => {
    const want = expectedNodeId(n);
    if (n.id !== want) add('id-mismatch', ['nodes', i, 'id'], `id ${n.id} should be ${want}`);
    const prev = nodes.get(n.id);
    if (prev) {
      if (stable(prev.node) === stable(n)) add('duplicate-node', ['nodes', i], `node ${n.id} appears twice (first at ${prev.index})`);
      else add('id-collision', ['nodes', i, 'id'], `node ${n.id} collides with a different node at ${prev.index}`);
    } else nodes.set(n.id, { node: n, index: i });
    const lower = caseFoldKey(n);
    const other = lowerIds.get(lower);
    if (other !== undefined && other !== n.id) add('id-case-collision', ['nodes', i, 'id'], `${n.id} and ${other} differ only by the case of the path`);
    lowerIds.set(lower, n.id);
    if ('path' in n) {
      const f = files.get(n.path);
      if (!f) add('unknown-file', ['nodes', i, 'path'], `${n.path} is not in files`);
      else if (n.kind !== 'file' && f.status !== 'analyzed') add('file-not-analyzed', ['nodes', i, 'path'], `${n.path} was not analyzed (${f.status})`);
    }
    checkEvidence(n.sources, ['nodes', i, 'sources'], false);
  });

  // edges ------------------------------------------------------------------------------------------------------
  const kindOf = (id: string): NodeKind | undefined => nodes.get(id)?.node.kind;
  const edges = new Map<string, { edge: GraphEnvelope['edges'][number]; index: number }>();
  env.edges.forEach((e, i) => {
    const want = makeEdgeId(e);
    if (e.id !== want) add('id-mismatch', ['edges', i, 'id'], `id ${e.id} should be ${want}`);
    const prev = edges.get(e.id);
    if (prev) {
      if (stable(prev.edge) === stable(e)) add('duplicate-edge', ['edges', i], `edge ${e.id} appears twice (first at ${prev.index})`);
      else add('id-collision', ['edges', i, 'id'], `edge ${e.id} collides with a different edge at ${prev.index}`);
    } else edges.set(e.id, { edge: e, index: i });

    const dir = EDGE_DIRECTIONS[e.kind];
    const fromKind = kindOf(e.from);
    if (!fromKind) add('dangling-edge', ['edges', i, 'from'], `from ${e.from} is not a node`);
    else if (!(dir.from as readonly string[]).includes(fromKind))
      add('edge-direction', ['edges', i, 'from'], `${e.kind} cannot start at a ${fromKind} node (allowed: ${dir.from.join(', ')})`);
    const targets: [string, (string | number)[]][] =
      e.resolutionStatus === 'resolved' ? [[e.to, ['edges', i, 'to']]] : e.resolutionStatus === 'ambiguous' ? e.candidates.map((c, j) => [c, ['edges', i, 'candidates', j]]) : [];
    for (const [id, path] of targets) {
      const toKind = kindOf(id);
      if (!toKind) add('dangling-edge', path, `${id} is not a node`);
      else if (!(dir.to as readonly string[]).includes(toKind))
        add('edge-direction', path, `${e.kind} cannot end at a ${toKind} node (allowed: ${dir.to.join(', ')})`);
    }
    if (e.resolutionStatus === 'ambiguous' && new Set(e.candidates).size !== e.candidates.length)
      add('resolution-inconsistent', ['edges', i, 'candidates'], 'candidates must be distinct');
    checkEvidence(e.evidence, ['edges', i, 'evidence'], false);
  });

  // diagnostics ------------------------------------------------------------------------------------------------
  env.diagnostics.forEach((d, i) => {
    checkEvidence(d.evidence, ['diagnostics', i, 'evidence'], true);
    d.relatedIds.forEach((id, j) => {
      if (!nodes.has(id) && !edges.has(id)) add('dangling-reference', ['diagnostics', i, 'relatedIds', j], `${id} is not a node or edge`);
    });
  });

  // status -----------------------------------------------------------------------------------------------------
  const hasError = env.diagnostics.some((d) => d.severity === 'error');
  if (env.status === 'failed') {
    if (env.nodes.length || env.edges.length) add('status-inconsistent', ['status'], 'a failed result has no nodes or edges (the Studio keeps the last good result, marked stale)');
    if (!hasError) add('status-inconsistent', ['status'], 'a failed result needs an error diagnostic');
  } else if (env.status === 'complete') {
    if (env.coverage.filesFailed > 0 || expected.filesFailed > 0) add('status-inconsistent', ['status'], 'a complete result has no failed files');
  } else if (!env.diagnostics.some((d) => d.severity !== 'info'))
    add('status-inconsistent', ['status'], 'a partial result needs a warning or error diagnostic saying what is missing');

  // canonical order --------------------------------------------------------------------------------------------
  if (issues.length === 0) {
    const canon = canonicalizeEnvelope(env);
    const keys = {
      files: (x: GraphEnvelope) => x.files.map((f) => f.path),
      nodes: (x: GraphEnvelope) => x.nodes.map((n) => n.id + '\u0000' + n.sources.map(evidenceKey).join('\u0001')),
      edges: (x: GraphEnvelope) => x.edges.map((e) => e.id + '\u0000' + e.evidence.map(evidenceKey).join('\u0001') + ('candidates' in e ? e.candidates.join(' ') : '')),
      diagnostics: (x: GraphEnvelope) => x.diagnostics.map((d) => diagnosticKey(d) + d.evidence.map(evidenceKey).join('\u0001')),
    };
    for (const [name, key] of Object.entries(keys))
      if (key(env).join('\n') !== key(canon).join('\n')) add('not-sorted', [name], `${name} are not in canonical order (use canonicalizeEnvelope)`);
  }
  return issues;
}
