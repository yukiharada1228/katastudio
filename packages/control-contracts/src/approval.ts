// Approval tokens for dangerous DB changes (design §9.1, §29: a destructive DB change runs only with the user's
// approval of exactly that plan). The token is issued after the user confirms the plan in the Studio UI and is
// verified by the management plane (the Studio local server, E21-04), never by the user's app or the agent.
//
// Rules (pure; the server and the mock both apply decideApprovalConsume):
// - A token is bound to (projectId, generation, planDigest). Consuming it with any other binding fails.
// - A token is single use: the first consume attempt marks it used, whether it succeeds or not, so a token cannot be
//   probed against several bindings.
// - A token expires `ttlMs` after issue (default 10 minutes).
// - The token travels only in POST bodies (both procedures are mutations): never in a URL, a Referer or storage.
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

export const DbApprovalConsumeInputSchema = z.strictObject({
  token: ApprovalTokenSchema,
  projectId: ProjectIdSchema,
  generation: GenerationSchema,
  planDigest: PlanDigestSchema,
});
export const DbApprovalConsumeOutputSchema = z.strictObject({ approvalId: OpaqueIdSchema, consumedAt: TimestampSchema });

export interface ApprovalRecord {
  readonly approvalId: string;
  readonly binding: ApprovalBinding;
  readonly expiresAt: number;
  readonly usedAt: number | null;
}

/** Failure reasons; the API maps unknown to NOT_FOUND and the others to CONFLICT. */
export type ApprovalRejection = 'unknown' | 'approval_used' | 'approval_expired' | 'approval_mismatch';

export type ApprovalDecision =
  | { readonly ok: true; readonly record: ApprovalRecord }
  | { readonly ok: false; readonly reason: ApprovalRejection; readonly record: ApprovalRecord | undefined };

/**
 * Decides a consume attempt. `record` is the stored record of the presented token (undefined if none). The returned
 * record is the one to store (marked used whenever a record existed and was not used yet).
 */
export function decideApprovalConsume(record: ApprovalRecord | undefined, request: ApprovalBinding, now: number): ApprovalDecision {
  if (record === undefined) return { ok: false, reason: 'unknown', record };
  if (record.usedAt !== null) return { ok: false, reason: 'approval_used', record };
  const used: ApprovalRecord = { ...record, usedAt: now };
  if (now >= record.expiresAt) return { ok: false, reason: 'approval_expired', record: used };
  const b = record.binding;
  if (b.projectId !== request.projectId || b.generation !== request.generation || b.planDigest !== request.planDigest)
    return { ok: false, reason: 'approval_mismatch', record: used };
  return { ok: true, record: used };
}
