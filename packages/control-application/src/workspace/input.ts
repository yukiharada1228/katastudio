// Input validation at the use-case boundary (Zod). Errors carry the field path and the Zod issue code only, never
// the received value or Zod's message, so that a secret pasted into a field is not echoed back or logged.
import {
  IDEMPOTENCY_KEY_PATTERN,
  OWNER_ID_PATTERN,
  WORKSPACE_ID_PATTERN,
  err,
  ok,
  type IdempotencyKey,
  type OwnerId,
  type Result,
  type WorkspaceId,
} from '@katastudio/control-domain';
import { z } from 'zod';

const owner = z.string().regex(OWNER_ID_PATTERN);
const workspaceId = z.string().regex(WORKSPACE_ID_PATTERN);
const idempotencyKey = z.string().regex(IDEMPOTENCY_KEY_PATTERN);

export const CommandInputSchema = z.strictObject({ owner, workspaceId, idempotencyKey });
export const StatusInputSchema = z.strictObject({ owner, workspaceId });

export interface CommandInput {
  readonly owner: OwnerId;
  readonly workspaceId: WorkspaceId;
  readonly idempotencyKey: IdempotencyKey;
}

export interface StatusInput {
  readonly owner: OwnerId;
  readonly workspaceId: WorkspaceId;
}

export type InvalidInput = { readonly type: 'invalid_input'; readonly issues: readonly { readonly path: string; readonly code: string }[] };

function issuesOf(e: z.ZodError): InvalidInput {
  return { type: 'invalid_input', issues: e.issues.map((i) => ({ path: i.path.map(String).join('.'), code: i.code })) };
}

export function parseCommandInput(raw: unknown): Result<CommandInput, InvalidInput> {
  const r = CommandInputSchema.safeParse(raw);
  if (!r.success) return err(issuesOf(r.error));
  // The patterns are the domain's own, so the brands below are justified.
  return ok({ owner: r.data.owner as OwnerId, workspaceId: r.data.workspaceId as WorkspaceId, idempotencyKey: r.data.idempotencyKey as IdempotencyKey });
}

export function parseStatusInput(raw: unknown): Result<StatusInput, InvalidInput> {
  const r = StatusInputSchema.safeParse(raw);
  if (!r.success) return err(issuesOf(r.error));
  return ok({ owner: r.data.owner as OwnerId, workspaceId: r.data.workspaceId as WorkspaceId });
}

const generation = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const NoticeSchema = z.strictObject({
  workspaceId,
  event: z.discriminatedUnion('type', [
    z.strictObject({ kind: z.literal('event'), type: z.literal('process_exited'), generation, exitCode: z.number().int().nullable() }),
    z.strictObject({
      kind: z.literal('event'),
      type: z.enum(['launch_succeeded', 'launch_failed', 'stop_succeeded', 'stop_failed', 'remove_succeeded', 'remove_failed', 'retry_due']),
      generation,
    }),
  ]),
});
