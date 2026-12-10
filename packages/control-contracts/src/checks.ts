// checks.list / checks.run (design §9: projectId, revision -> CheckResult[] / jobId). A check result is tied to the
// revision it ran on; a result for an older revision than the current source is `stale` and must not be shown as
// the current state (UX-05: no faked success).
import { z } from 'zod';
import { DisplayTextSchema, IdempotencyKeySchema, OpaqueIdSchema, ProjectIdSchema, RevisionSchema, TimestampSchema } from './common.ts';

export const CHECK_STATUSES = ['not_run', 'queued', 'running', 'passed', 'failed', 'error', 'skipped'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const CheckIdSchema = z.string().regex(/^[a-z][a-z0-9.-]{0,63}$/);

const counts = z.strictObject({ errors: z.int().min(0), warnings: z.int().min(0) });

export const CheckResultSchema = z
  .strictObject({
    checkId: CheckIdSchema,
    title: DisplayTextSchema,
    status: z.enum(CHECK_STATUSES),
    /** The revision the result belongs to; null before the first run. */
    revision: RevisionSchema.nullable(),
    stale: z.boolean(),
    startedAt: TimestampSchema.nullable(),
    finishedAt: TimestampSchema.nullable(),
    findings: counts,
  })
  .superRefine((r, ctx) => {
    const finished = r.status === 'passed' || r.status === 'failed' || r.status === 'error' || r.status === 'skipped';
    if (r.status === 'not_run' && (r.revision !== null || r.startedAt !== null || r.finishedAt !== null))
      ctx.addIssue({ code: 'custom', path: ['status'], message: 'a check that has not run has no revision or times' });
    if (finished && r.finishedAt === null) ctx.addIssue({ code: 'custom', path: ['finishedAt'], message: 'a finished check has finishedAt' });
    if (!finished && r.finishedAt !== null) ctx.addIssue({ code: 'custom', path: ['finishedAt'], message: 'an unfinished check has no finishedAt' });
    if (r.status === 'passed' && r.findings.errors > 0) ctx.addIssue({ code: 'custom', path: ['findings'], message: 'a passed check has no errors' });
    if (r.status !== 'not_run' && r.revision === null) ctx.addIssue({ code: 'custom', path: ['revision'], message: 'a check that ran has a revision' });
  });
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const ChecksListInputSchema = z.strictObject({ projectId: ProjectIdSchema, revision: RevisionSchema.optional() });
export const ChecksListOutputSchema = z.strictObject({
  /** The current source revision, or null when the project has none yet. */
  currentRevision: RevisionSchema.nullable(),
  results: z.array(CheckResultSchema).max(200),
});

export const ChecksRunInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  /** Omitted: the current revision. */
  revision: RevisionSchema.optional(),
  idempotencyKey: IdempotencyKeySchema,
});
export const ChecksRunOutputSchema = z.strictObject({ jobId: OpaqueIdSchema, state: z.enum(['queued', 'running']) });
