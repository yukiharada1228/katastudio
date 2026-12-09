// Zod schemas of the graph contract (schemaVersion 1). All objects are strict: unknown fields (including layout
// coordinates such as x/y/position) and unknown kinds are rejected. Cross-element rules (IDs, dangling edges,
// directions, line ranges, coverage, status) are checked by validateEnvelope in validate.ts.
import { z } from 'zod';
import {
  DottedIdentifierSchema,
  IdentifierSchema,
  MessageSchema,
  NPM_PACKAGE_NAME,
  PYPI_PACKAGE_NAME,
  RelPathSchema,
  RoutePatternSchema,
  SpecifierSchema,
  SqlIdentifierSchema,
  SqlTypeSchema,
  safeText,
} from './text.ts';
import { ANALYZER_VERSION, SCHEMA_VERSION } from './version.ts';

export const LIMITS = {
  files: 200_000,
  nodes: 1_000_000,
  edges: 2_000_000,
  diagnostics: 100_000,
  evidencePerElement: 256,
  candidates: 64,
  relatedIds: 256,
  idLength: 4096,
} as const;

// ---------------------------------------------------------------------------------------------------------------
// primitives

/** Content hash of the analysed file set (ADR-014: the working tree, uncommitted changes included). */
export const RevisionSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/, 'revision must be sha256:<64 lowercase hex>');
export const AnalyzerVersionSchema = z.string().max(256).regex(ANALYZER_VERSION, 'analyzerVersion must be <package name>@<semver>');
const IdSchema = z
  .string()
  .min(3)
  .max(LIMITS.idLength)
  // IDs are built with makeNodeId/makeEdgeId, which percent-encode whitespace and control characters
  .regex(/^[^\s<>]+$/, 'id must not contain whitespace or "<>"');
export const NodeIdSchema = IdSchema;
export const EdgeIdSchema = IdSchema;
const LabelSchema = safeText(256);
const QualifiedNameSchema = safeText(512);

// ---------------------------------------------------------------------------------------------------------------
// evidence (§29.10: path, range, symbol, kind). The revision is the envelope's `revision` for every evidence.

export const EVIDENCE_KINDS = [
  'declaration', // the element's own declaration
  'import-declaration',
  'export-declaration',
  'dynamic-import',
  'require-call',
  'call-expression',
  'type-reference',
  'jsx-element',
  'registration', // explicit registration (router entry, DI binding, module manifest)
  'schema-declaration', // Drizzle table/column/relation declaration
] as const;

const PositiveInt = z.int().min(1).max(10_000_000);

export const RangeSchema = z
  .strictObject({
    startLine: PositiveInt,
    startColumn: PositiveInt.optional(),
    endLine: PositiveInt,
    endColumn: PositiveInt.optional(),
  })
  .superRefine((r, ctx) => {
    if (r.endLine < r.startLine) ctx.addIssue({ code: 'custom', message: 'endLine < startLine', params: { reason: 'invalid-range' } });
    else if (r.endLine === r.startLine && r.startColumn !== undefined && r.endColumn !== undefined && r.endColumn < r.startColumn)
      ctx.addIssue({ code: 'custom', message: 'endColumn < startColumn', params: { reason: 'invalid-range' } });
  });

export const EvidenceSchema = z.strictObject({
  path: RelPathSchema,
  range: RangeSchema,
  symbol: safeText(512).optional(),
  kind: z.enum(EVIDENCE_KINDS),
});

// ---------------------------------------------------------------------------------------------------------------
// nodes

const nodeBase = {
  id: NodeIdSchema,
  label: LabelSchema,
};
const sources = (min: number) => z.array(EvidenceSchema).min(min).max(LIMITS.evidencePerElement);

export const FILE_LANGUAGES = ['typescript', 'tsx', 'javascript', 'jsx', 'python', 'css', 'json', 'image', 'sql', 'markdown', 'other'] as const;

export const FileNodeSchema = z.strictObject({
  ...nodeBase,
  kind: z.literal('file'),
  path: RelPathSchema,
  sources: sources(0),
  attributes: z.strictObject({ language: z.enum(FILE_LANGUAGES) }),
});

/** A package outside the project, named by the specifier's package name (`react`, not `@types/react`). */
export const ExternalNodeSchema = z.strictObject({
  ...nodeBase,
  kind: z.literal('external'),
  sources: z.array(EvidenceSchema).max(0),
  attributes: z.discriminatedUnion('ecosystem', [
    z.strictObject({ ecosystem: z.literal('npm'), packageName: z.string().max(214).regex(NPM_PACKAGE_NAME, 'invalid npm package name') }),
    z.strictObject({ ecosystem: z.literal('pypi'), packageName: z.string().max(214).regex(PYPI_PACKAGE_NAME, 'invalid PyPI package name') }),
  ]),
});

const declared = {
  ...nodeBase,
  path: RelPathSchema,
  qualifiedName: QualifiedNameSchema,
  sources: sources(1),
};

export const SYMBOL_KINDS = ['function', 'class', 'interface', 'type-alias', 'variable', 'enum', 'namespace'] as const;

export const SymbolNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('symbol'),
  attributes: z.strictObject({ symbolKind: z.enum(SYMBOL_KINDS), exported: z.boolean() }),
});

export const ComponentNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('component'),
  attributes: z.strictObject({ framework: z.enum(['react']), exported: z.boolean() }),
});

export const TrpcProcedureNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('trpc-procedure'),
  attributes: z.strictObject({
    procedurePath: DottedIdentifierSchema, // `todo.create`
    procedureType: z.enum(['query', 'mutation', 'subscription']).nullable(), // null: not determinable statically
  }),
});

export const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'ALL'] as const;

export const RouteNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('route'),
  attributes: z.strictObject({
    routeKind: z.enum(['page', 'http']),
    method: z.enum(HTTP_METHODS).nullable(), // null for page routes
    pattern: RoutePatternSchema,
  }),
});

export const DbTableNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('db-table'),
  attributes: z.strictObject({
    tableName: SqlIdentifierSchema,
    dialect: z.enum(['sqlite', 'postgresql', 'mysql']).nullable(),
  }),
});

export const DbColumnNodeSchema = z.strictObject({
  ...declared,
  kind: z.literal('db-column'),
  attributes: z.strictObject({
    columnName: SqlIdentifierSchema,
    // null: not determinable statically (reported as unknown, never guessed)
    dataType: SqlTypeSchema.nullable(),
    notNull: z.boolean().nullable(),
    primaryKey: z.boolean().nullable(),
    unique: z.boolean().nullable(),
  }),
});

export const GraphNodeSchema = z.discriminatedUnion('kind', [
  FileNodeSchema,
  ExternalNodeSchema,
  SymbolNodeSchema,
  ComponentNodeSchema,
  TrpcProcedureNodeSchema,
  RouteNodeSchema,
  DbTableNodeSchema,
  DbColumnNodeSchema,
]);

export type GraphNode = z.infer<typeof GraphNodeSchema>;
export type NodeKind = GraphNode['kind'];
export const NODE_KINDS = GraphNodeSchema.options.map((o) => o.shape.kind.value) as readonly NodeKind[];

// ---------------------------------------------------------------------------------------------------------------
// edges

/**
 * Edge kinds, their fixed direction and the node kinds allowed at each end. The direction is part of the meaning:
 * imports: importer -> imported, foreign-key: child column -> parent column, state-transition: input -> output,
 * contains: parent -> child, calls/invokes/routes-to: caller -> callee, implements: implementation -> interface.
 */
export const EDGE_DIRECTIONS = {
  imports: { from: ['file'], to: ['file', 'external'] },
  're-exports': { from: ['file'], to: ['file', 'external'] },
  contains: { from: ['file', 'symbol', 'db-table'], to: ['symbol', 'component', 'trpc-procedure', 'route', 'db-table', 'db-column'] },
  'calls-procedure': { from: ['file', 'symbol', 'component'], to: ['trpc-procedure'] },
  invokes: { from: ['trpc-procedure', 'route', 'symbol', 'component'], to: ['symbol'] },
  'routes-to': { from: ['route'], to: ['component', 'symbol'] },
  'references-table': { from: ['file', 'symbol', 'trpc-procedure'], to: ['db-table', 'db-column'] },
  'foreign-key': { from: ['db-column'], to: ['db-column'] },
  relation: { from: ['db-table'], to: ['db-table'] },
  implements: { from: ['symbol'], to: ['symbol'] },
  'state-transition': { from: ['symbol'], to: ['symbol'] },
} as const satisfies Record<string, { from: readonly NodeKind[]; to: readonly NodeKind[] }>;

const Empty = z.strictObject({});

/**
 * Per-kind attributes. For imports, typeOnly/dynamic are true only when every merged occurrence is; specifier is null
 * when it is not a string literal (`import(name)`).
 */
export const EDGE_ATTRIBUTE_SCHEMAS = {
  imports: z.strictObject({ specifier: SpecifierSchema.nullable(), typeOnly: z.boolean().nullable(), dynamic: z.boolean() }),
  're-exports': z.strictObject({ specifier: SpecifierSchema, typeOnly: z.boolean().nullable() }),
  contains: Empty,
  'calls-procedure': z.strictObject({ callType: z.enum(['query', 'mutation', 'subscription']).nullable() }),
  invokes: Empty,
  'routes-to': Empty,
  'references-table': z.strictObject({ access: z.enum(['read', 'write', 'read-write']).nullable() }),
  'foreign-key': z.strictObject({
    constraintName: SqlIdentifierSchema.nullable(),
    onDelete: z.enum(['cascade', 'restrict', 'no action', 'set null', 'set default']).nullable(),
  }),
  relation: z.strictObject({ relationKind: z.enum(['one', 'many']), relationName: IdentifierSchema.nullable() }),
  implements: Empty,
  'state-transition': Empty,
} as const satisfies Record<keyof typeof EDGE_DIRECTIONS, z.ZodType>;

export type EdgeKind = keyof typeof EDGE_DIRECTIONS;
export const EDGE_KINDS = Object.keys(EDGE_DIRECTIONS) as EdgeKind[];

/**
 * resolutionStatus (ADR-042, split per E13-03):
 * - resolved:   `to` is a node of this envelope. Only resolved edges are drawn as arrows.
 * - unresolved: the target does not exist (module/file/symbol not found, package not installed).
 * - unknown:    the target may exist but cannot be determined statically (needs type information, dynamic
 *               expression, dynamic dispatch, unsupported syntax, limits). Never guessed.
 * - ambiguous:  several candidates match; `candidates` lists them and no single arrow is drawn.
 * An external package is not a status: an import of `react` is resolved to the node `external:npm/react`.
 */
export const RESOLUTION_STATUSES = ['resolved', 'unresolved', 'unknown', 'ambiguous'] as const;
export type ResolutionStatus = (typeof RESOLUTION_STATUSES)[number];

export const UNRESOLVED_REASONS = ['module-not-found', 'file-not-found', 'symbol-not-found', 'package-not-installed'] as const;
export const UNKNOWN_REASONS = [
  'needs-type-information',
  'dynamic-expression',
  'dynamic-dispatch',
  'unsupported-syntax',
  'parse-error',
  'limit-exceeded',
] as const;
export const AMBIGUOUS_REASONS = ['multiple-candidates'] as const;
export const RESOLUTION_REASONS = [...UNRESOLVED_REASONS, ...UNKNOWN_REASONS, ...AMBIGUOUS_REASONS] as const;

/** What the source referred to when the target is not a single node: the specifier and/or the symbol text. */
export const TargetSchema = z
  .strictObject({ specifier: SpecifierSchema.optional(), symbol: safeText(512).optional() })
  .refine((t) => t.specifier !== undefined || t.symbol !== undefined, { message: 'target needs a specifier or a symbol' });

const edgeFields = {
  id: EdgeIdSchema,
  kind: z.enum(EDGE_KINDS as [EdgeKind, ...EdgeKind[]]),
  from: NodeIdSchema,
  evidence: z.array(EvidenceSchema).min(1).max(LIMITS.evidencePerElement),
  attributes: z.record(z.string(), z.unknown()),
};

export const ResolvedEdgeSchema = z.strictObject({ ...edgeFields, resolutionStatus: z.literal('resolved'), to: NodeIdSchema });
export const UnresolvedEdgeSchema = z.strictObject({
  ...edgeFields,
  resolutionStatus: z.literal('unresolved'),
  to: z.null(),
  target: TargetSchema,
  reason: z.enum(UNRESOLVED_REASONS),
});
export const UnknownEdgeSchema = z.strictObject({
  ...edgeFields,
  resolutionStatus: z.literal('unknown'),
  to: z.null(),
  target: TargetSchema,
  reason: z.enum(UNKNOWN_REASONS),
});
export const AmbiguousEdgeSchema = z.strictObject({
  ...edgeFields,
  resolutionStatus: z.literal('ambiguous'),
  to: z.null(),
  target: TargetSchema,
  reason: z.enum(AMBIGUOUS_REASONS),
  candidates: z.array(NodeIdSchema).min(2).max(LIMITS.candidates),
});

export const GraphEdgeSchema = z
  .discriminatedUnion('resolutionStatus', [ResolvedEdgeSchema, UnresolvedEdgeSchema, UnknownEdgeSchema, AmbiguousEdgeSchema])
  .superRefine((e, ctx) => {
    const attrs = EDGE_ATTRIBUTE_SCHEMAS[e.kind].safeParse(e.attributes);
    if (!attrs.success)
      for (const issue of attrs.error.issues) ctx.addIssue({ ...issue, path: ['attributes', ...issue.path] });
    if (e.kind === 'contains' && e.resolutionStatus !== 'resolved')
      ctx.addIssue({ code: 'custom', path: ['resolutionStatus'], message: 'contains edges are always resolved', params: { reason: 'resolution-inconsistent' } });
  });

export type GraphEdge = z.infer<typeof GraphEdgeSchema>;
export type ResolvedEdge = z.infer<typeof ResolvedEdgeSchema>;

export function isResolvedEdge(e: GraphEdge): e is ResolvedEdge {
  return e.resolutionStatus === 'resolved';
}

// ---------------------------------------------------------------------------------------------------------------
// diagnostics, files, envelope

export const DiagnosticSchema = z.strictObject({
  code: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,63}$/, 'diagnostic code must be [A-Za-z][A-Za-z0-9._-]*'),
  severity: z.enum(['info', 'warning', 'error']),
  message: MessageSchema,
  evidence: z.array(EvidenceSchema).max(LIMITS.evidencePerElement),
  relatedIds: z.array(IdSchema).max(LIMITS.relatedIds),
});
export type Diagnostic = z.infer<typeof DiagnosticSchema>;

/**
 * A file of the analysed set. lineCount counts lines split at LF, CRLF or CR; a final line break does not start a
 * new line; an empty file has 0 lines. It may be null only for skipped files (e.g. images).
 */
export const FileEntrySchema = z
  .strictObject({
    path: RelPathSchema,
    status: z.enum(['analyzed', 'failed', 'skipped']),
    lineCount: z.int().min(0).max(10_000_000).nullable(),
  })
  .refine((f) => f.status === 'skipped' || f.lineCount !== null, { message: 'lineCount is required unless the file was skipped', path: ['lineCount'] });
export type FileEntry = z.infer<typeof FileEntrySchema>;

export const CoverageSchema = z.strictObject({
  filesTotal: z.int().min(0),
  filesAnalyzed: z.int().min(0),
  filesFailed: z.int().min(0),
  filesSkipped: z.int().min(0),
});
export type Coverage = z.infer<typeof CoverageSchema>;

export const ANALYSIS_STATUSES = ['complete', 'partial', 'failed'] as const;

export const GraphEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  analyzerVersion: AnalyzerVersionSchema,
  /** The revision every node, edge and evidence of this envelope belongs to (§29.10 sourceRevision). */
  revision: RevisionSchema,
  /**
   * The latest revision that passed independent verification when this result was produced, or null. When it differs
   * from `revision`, the Studio shows this result apart from the verified one (§29.10).
   */
  verifiedRevision: RevisionSchema.nullable(),
  status: z.enum(ANALYSIS_STATUSES),
  /** A newer revision exists; this is the last good result shown with a stale mark (§10). */
  stale: z.boolean(),
  coverage: CoverageSchema,
  files: z.array(FileEntrySchema).max(LIMITS.files),
  nodes: z.array(GraphNodeSchema).max(LIMITS.nodes),
  edges: z.array(GraphEdgeSchema).max(LIMITS.edges),
  diagnostics: z.array(DiagnosticSchema).max(LIMITS.diagnostics),
});

export type GraphEnvelope = z.infer<typeof GraphEnvelopeSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
