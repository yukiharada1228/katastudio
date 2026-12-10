// workspace.* (design §9), read as the local dev environment of a project (E04-01, ADR-050). The state values come
// from @katastudio/control-domain (WORKSPACE_STATUSES, FailureReason) and the output mirrors the use-cases'
// WorkspaceView (@katastudio/control-application); test/domain-alignment.test.ts checks the types line up.
// `workspace.connection` (PTY/preview connection descriptors) belongs to E19-01/E21 and is not defined here; the
// hosted `profile` and `quota` fields are dropped.
import { WORKSPACE_STATUSES, type WorkspaceStatus } from '@katastudio/control-domain';
import { z } from 'zod';
import { GenerationSchema, IdempotencyKeySchema, ProjectIdSchema, TimestampSchema } from './common.ts';

export const WorkspaceStatusSchema = z.enum(WORKSPACE_STATUSES as unknown as [WorkspaceStatus, ...WorkspaceStatus[]]);

export const FailureReasonSchema = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('launch_failed'), attempts: z.int().min(1).max(1000) }),
  z.strictObject({ code: z.literal('exited'), exitCode: z.int().min(-2_147_483_648).max(4_294_967_295).nullable() }),
  z.strictObject({ code: z.literal('stop_failed') }),
  z.strictObject({ code: z.literal('remove_failed') }),
]);

const base = { workspaceId: ProjectIdSchema, generation: GenerationSchema };
const plain = (s: Exclude<WorkspaceStatus, 'provisioning' | 'error'>) => z.strictObject({ ...base, status: z.literal(s) });

/** One variant per status, so a view cannot carry fields of another status (e.g. a reason while running). */
export const WorkspaceViewSchema = z.discriminatedUnion('status', [
  plain('new'),
  z.strictObject({ ...base, status: z.literal('provisioning'), attempt: z.int().min(1).max(1000), retryAt: TimestampSchema.exactOptional() }),
  plain('running'),
  plain('stopping'),
  plain('stopped'),
  z.strictObject({ ...base, status: z.literal('error'), reason: FailureReasonSchema }),
  plain('deleting'),
  plain('deleted'),
]);
export type WorkspaceViewContract = z.infer<typeof WorkspaceViewSchema>;

/** Whether the dev server answers (probed by the Studio server; `unknown` until the first probe). */
export const READINESS_VALUES = ['ready', 'not_ready', 'unknown'] as const;

export const WorkspaceStartInputSchema = z.strictObject({ projectId: ProjectIdSchema, idempotencyKey: IdempotencyKeySchema });
export const WorkspaceStartOutputSchema = WorkspaceViewSchema;

export const WorkspaceStopInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  /** The generation the UI saw; a different current generation is a CONFLICT (stale_generation). */
  generation: GenerationSchema,
  idempotencyKey: IdempotencyKeySchema,
});
export const WorkspaceStopOutputSchema = WorkspaceViewSchema;

export const WorkspaceStatusInputSchema = z.strictObject({ projectId: ProjectIdSchema });
export const WorkspaceStatusOutputSchema = z.strictObject({
  workspace: WorkspaceViewSchema,
  readiness: z.enum(READINESS_VALUES),
});
