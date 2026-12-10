// Common `--json` output of every kata command (ADR-023, design §22.2, §29.8). With `--json`, stdout carries exactly
// one JSON document of this shape and nothing else; logs go to stderr with secrets removed. The CLI does not depend
// on the Studio management API (§22.2).
//
// Terminology: `planDigest` (design §29.8, E32-12) is the only name. The `planHash` of design §22.2/§24.2 means the
// same thing and is not a separate field (docs/planning/design-refinements.md).
import { z } from 'zod';
import { GitCommitSchema, MULTI_LINE_PATTERN, Sha256Schema } from './common.ts';
import { COMMAND_STATUSES, EXIT_CODE_VALUES, STATUS_EXIT_CODE } from './exit-codes.ts';
import { SECRET_LIKE_KEY } from './lock.ts';
import { ProjectPathSchema } from './paths.ts';

export const OUTPUT_SCHEMA_VERSION = 1;

/** Public commands (design §22.2, §29.8; `recover` from ADR-024). P1 commands are listed so their output shape is fixed early. */
export const COMMANDS = ['init', 'add', 'list', 'search', 'doctor', 'check', 'graph', 'generate', 'inspect', 'recover', 'diff', 'update', 'remove'] as const;

/**
 * Commands that produce or consume a plan and therefore always report planDigest. `init` joined in E32-06: it places
 * a whole template, has a --dry-run and binds its plan by planDigest like add (ADR-023 addendum).
 */
export const PLANNING_COMMANDS = ['init', 'add', 'generate', 'update', 'remove'] as const;

const PositiveInt = z.int().min(1).max(10_000_000);

/** 1-based line/column range, the same shape as the graph contract's evidence range (@katastudio/graph-contract). */
export const SourceRangeSchema = z
  .strictObject({
    startLine: PositiveInt,
    startColumn: PositiveInt.optional(),
    endLine: PositiveInt,
    endColumn: PositiveInt.optional(),
  })
  .superRefine((r, ctx) => {
    if (r.endLine < r.startLine) ctx.addIssue({ code: 'custom', message: 'endLine < startLine' });
    else if (r.endLine === r.startLine && r.startColumn !== undefined && r.endColumn !== undefined && r.endColumn < r.startColumn)
      ctx.addIssue({ code: 'custom', message: 'endColumn < startColumn' });
  });

/**
 * Rule IDs are namespaced: `kata/<name>` for the CLI and engine (e.g. `kata/preimage-mismatch`),
 * `arch/<group>/<name>` for the architecture rules (ADR-041), `manifest/<name>`, `lock/<name>`, and the checks'
 * own namespaces (`tsc/TS2322`, `eslint/<rule>`, `vitest/<name>`, `drizzle/<name>`).
 */
export const RULE_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\/[A-Za-z0-9@][A-Za-z0-9@._:-]*){1,3}$/;

export const DiagnosticSchema = z
  .strictObject({
    ruleId: z.string().max(128).regex(RULE_ID_PATTERN),
    severity: z.enum(['error', 'warning', 'info']),
    sourcePath: ProjectPathSchema.optional(),
    sourceRange: SourceRangeSchema.optional(),
    message: z.string().min(1).max(2000).regex(MULTI_LINE_PATTERN).meta({ description: 'human-readable; never a secret value or a record value' }),
  })
  .superRefine((d, ctx) => {
    if (d.sourceRange && !d.sourcePath) ctx.addIssue({ code: 'custom', path: ['sourceRange'], message: 'sourceRange requires sourcePath' });
  });
export type Diagnostic = z.infer<typeof DiagnosticSchema>;

/** One file of a plan, by hash only (no content in the output). null hash: the file does not exist on that side. */
export const PlannedChangeSchema = z
  .strictObject({
    path: ProjectPathSchema,
    action: z.enum(['create', 'modify', 'delete']),
    preimageSha256: Sha256Schema.nullable(),
    postimageSha256: Sha256Schema.nullable(),
  })
  .superRefine((c, ctx) => {
    const ok =
      (c.action === 'create' && c.preimageSha256 === null && c.postimageSha256 !== null) ||
      (c.action === 'modify' && c.preimageSha256 !== null && c.postimageSha256 !== null && c.preimageSha256 !== c.postimageSha256) ||
      (c.action === 'delete' && c.preimageSha256 !== null && c.postimageSha256 === null);
    if (!ok) ctx.addIssue({ code: 'custom', message: `hashes do not match action ${c.action}` });
  });

/** A target whose current content is not the plan's preimage (E32-12 C3). actualSha256 null: the file is gone. */
export const ConflictSchema = z.strictObject({
  path: ProjectPathSchema,
  expectedSha256: Sha256Schema.nullable(),
  actualSha256: Sha256Schema.nullable(),
});

/** Classification of each file of an unfinished operation (ADR-024 recovery; E32-12 §3.2). */
export const RecoveryFileSchema = z.strictObject({
  path: ProjectPathSchema,
  state: z.enum(['applied', 'not-applied', 'moved-aside', 'foreign']),
});

/**
 * Keys `data` may not use at any depth: names that would carry file content, environment variables or database
 * values, and credential-like names (the lock's {@link SECRET_LIKE_KEY}). This is a guard until each command fixes
 * its own strict `data` schema (E32-05 and later); it cannot stop a value under an innocent key (ADR-025 RISK).
 */
export const FORBIDDEN_DATA_KEY = /^(contents?|body|raw|bytes|base64|env|environment|vars|rows?|records?|values?)$/i;
/** Keys that list secret *names* (ADR-025: unset secrets are reported by name), exempt from the credential-key guard. */
const SECRET_NAME_LIST_KEY = /^((required|missing|unset)Secrets|[a-z][A-Za-z0-9]*Names)$/;
const DATA_MAX_DEPTH = 8;

function dataKeyProblems(value: unknown, path: (string | number)[], report: (path: (string | number)[], message: string) => void): void {
  if (path.length > DATA_MAX_DEPTH * 2) {
    report(path, `data nests deeper than ${DATA_MAX_DEPTH} levels`);
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => dataKeyProblems(v, [...path, i], report));
  else if (value !== null && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_DATA_KEY.test(k) || (SECRET_LIKE_KEY.test(k) && !SECRET_NAME_LIST_KEY.test(k)))
        report([...path, k], 'data key would carry file content, environment, database values or a credential (ADR-025)');
      else dataKeyProblems(v, [...path, k], report);
    }
}

export const CommandOutputSchema = z
  .strictObject({
    schemaVersion: z.literal(OUTPUT_SCHEMA_VERSION),
    command: z.enum(COMMANDS),
    operationId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    status: z.enum(COMMAND_STATUSES),
    exitCode: z.union(EXIT_CODE_VALUES.map((c) => z.literal(c)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]]),
    dryRun: z.boolean(),
    revision: z
      .strictObject({
        base: GitCommitSchema.nullable().meta({ description: 'HEAD when the command started; null outside Git or before the first commit' }),
        dirty: z.boolean().nullable().meta({ description: 'uncommitted changes at start; null when unknown' }),
      })
      .meta({ description: 'source revision the result refers to' }),
    planDigest: Sha256Schema.nullable().meta({ description: 'SHA-256 of the canonical plan (§29.8); the same value for dry-run and apply' }),
    diagnostics: z.array(DiagnosticSchema).max(10_000),
    changes: z.array(PlannedChangeSchema).optional(),
    conflicts: z.array(ConflictSchema).optional(),
    recovery: z.array(RecoveryFileSchema).optional(),
    data: z
      .record(z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/), z.unknown())
      .superRefine((d, ctx) => dataKeyProblems(d, [], (path, message) => ctx.addIssue({ code: 'custom', path, message })))
      .optional()
      .meta({
        description:
          'command-specific payload; each command fixes its own strict schema (E32-05 and later). Until then no key at any depth may name content, env, rows/values or a credential',
      }),
  })
  .superRefine((o, ctx) => {
    const issue = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    if (o.exitCode !== STATUS_EXIT_CODE[o.status]) issue(['exitCode'], `status ${o.status} has exit code ${STATUS_EXIT_CODE[o.status]}`);
    const hasError = o.diagnostics.some((d) => d.severity === 'error');
    if (o.exitCode !== 0 && !hasError) issue(['diagnostics'], 'a failed command reports at least one error diagnostic');
    if (o.exitCode === 0 && hasError) issue(['diagnostics'], 'a successful command has no error diagnostic');
    if (o.status === 'planned' && !o.dryRun) issue(['dryRun'], 'status planned is a dry-run');
    if (o.dryRun && o.recovery !== undefined) issue(['recovery'], 'a dry-run does not recover');
    const planning = (PLANNING_COMMANDS as readonly string[]).includes(o.command);
    if (!planning && o.dryRun) issue(['dryRun'], `${o.command} has no dry-run`);
    // A plan exists whenever planning got past input validation; it is what the user or Claude approves.
    if (planning && ['ok', 'planned', 'already-applied', 'conflict', 'verification-failed'].includes(o.status) && o.planDigest === null)
      issue(['planDigest'], `${o.command} with status ${o.status} reports the planDigest`);
    if (!planning && o.planDigest !== null) issue(['planDigest'], `${o.command} has no plan`);
    if (o.status === 'conflict' && (o.conflicts === undefined || o.conflicts.length === 0))
      issue(['conflicts'], 'a conflict lists the conflicting paths (busy is its own status)');
    if (o.status === 'recovery-required' && (o.recovery === undefined || o.recovery.length === 0))
      issue(['recovery'], 'recovery-required lists the file classification');
  })
  .meta({ title: 'kata --json output', description: 'ADR-023; schemaVersion 1' });

export type CommandOutput = z.infer<typeof CommandOutputSchema>;
