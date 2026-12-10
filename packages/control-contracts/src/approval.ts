// Approval tokens for dangerous DB changes (design §9.1, §29: a destructive DB change runs only with the user's
// approval of exactly that plan, for the current state of the project).
//
// Who does what (local Studio, ADR-050):
// - Issue is a public procedure (`dbApproval.issue`): the Studio UI calls it after the user confirms the plan.
// - Consume is NOT a public procedure. The only consumer is the management plane itself (the Studio local server,
//   E21-04), which consumes the token in-process right before it applies the DB change, through
//   `decideApprovalConsume`. Exposing consume over HTTP would let anything holding the browser session burn a pending
//   token, and the server would have to call its own API. The user's app and the agent never see or verify a token.
//
// Rules (pure; the server and the mock both apply decideApprovalConsume):
// - A token is bound to (projectId, generation, planDigest). Consuming it with any other binding fails.
// - The binding must also match the project's CURRENT state: the project must still exist and its workspace
//   generation must still equal the bound generation. A token issued before a stop/start (or a delete) is stale.
// - A token is single use: the first consume attempt marks it used, whether it succeeds or not, so a token cannot be
//   probed against several bindings.
// - A token expires `ttlMs` after issue (default 10 minutes).
// - The token travels only in POST bodies (issue is a mutation): never in a URL, a Referer or storage.
import { z } from 'zod';
import { GenerationSchema, IdempotencyKeySchema, OpaqueIdSchema, ProjectIdSchema, TimestampSchema } from './common.ts';

export const PlanDigestSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/);
/** 32 random bytes, base64url without padding. */
export const ApprovalTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const DEFAULT_APPROVAL_TTL_MS = 10 * 60 * 1000;

export const ApprovalBindingSchema = z.strictObject({
  projectId: ProjectIdSchema,
  generation: GenerationSchema,
  planDigest: PlanDigestSchema,
});
export type ApprovalBinding = z.infer<typeof ApprovalBindingSchema>;

export const DbApprovalIssueInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  generation: GenerationSchema,
  planDigest: PlanDigestSchema,
  idempotencyKey: IdempotencyKeySchema,
});
export const DbApprovalIssueOutputSchema = z.strictObject({
  approvalId: OpaqueIdSchema,
  token: ApprovalTokenSchema,
  expiresAt: TimestampSchema,
  binding: ApprovalBindingSchema,
});

/**
 * What the management plane presents when it consumes a token (in-process; not an HTTP procedure). The binding fields
 * are the plan the server is about to apply.
 */
export const ApprovalConsumeRequestSchema = z.strictObject({
  token: ApprovalTokenSchema,
  projectId: ProjectIdSchema,
  generation: GenerationSchema,
  planDigest: PlanDigestSchema,
});
export type ApprovalConsumeRequest = z.infer<typeof ApprovalConsumeRequestSchema>;

export interface ApprovalRecord {
  readonly approvalId: string;
  readonly binding: ApprovalBinding;
  readonly expiresAt: number;
  readonly usedAt: number | null;
}

/** The project's current state as the server sees it at consume time; undefined when the project no longer exists. */
export interface ApprovalProjectState {
  readonly generation: number;
}

export type ApprovalRejection =
  | 'unknown'
  | 'approval_used'
  | 'approval_expired'
  | 'approval_mismatch'
  | 'project_not_found'
  | 'stale_generation';

export type ApprovalDecision =
  | { readonly ok: true; readonly record: ApprovalRecord }
  | { readonly ok: false; readonly reason: ApprovalRejection; readonly record: ApprovalRecord | undefined };

/**
 * Decides a consume attempt. `record` is the stored record of the presented token (undefined if none); `current` is
 * the current state of `request.projectId` (undefined if the project does not exist). The returned record is the one
 * to store (marked used whenever a record existed and was not used yet).
 */
export function decideApprovalConsume(
  record: ApprovalRecord | undefined,
  request: ApprovalBinding,
  current: ApprovalProjectState | undefined,
  now: number,
): ApprovalDecision {
  if (record === undefined) return { ok: false, reason: 'unknown', record };
  if (record.usedAt !== null) return { ok: false, reason: 'approval_used', record };
  const used: ApprovalRecord = { ...record, usedAt: now };
  if (now >= record.expiresAt) return { ok: false, reason: 'approval_expired', record: used };
  const b = record.binding;
  if (b.projectId !== request.projectId || b.generation !== request.generation || b.planDigest !== request.planDigest)
    return { ok: false, reason: 'approval_mismatch', record: used };
  if (current === undefined) return { ok: false, reason: 'project_not_found', record: used };
  if (current.generation !== b.generation) return { ok: false, reason: 'stale_generation', record: used };
  return { ok: true, record: used };
}
