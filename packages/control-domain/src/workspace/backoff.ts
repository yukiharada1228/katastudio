import { err, ok, type Result } from '../result.ts';
import type { RetryPolicy } from './types.ts';

/** Initial values; to be tuned with E06-02's measurements of local dev-server start-up. */
export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 5, baseDelayMs: 1_000, maxDelayMs: 30_000 };

export type InvalidPolicy = { readonly type: 'invalid_policy'; readonly field: keyof RetryPolicy };

export function parseRetryPolicy(p: RetryPolicy): Result<RetryPolicy, InvalidPolicy> {
  if (!Number.isSafeInteger(p.maxAttempts) || p.maxAttempts < 1 || p.maxAttempts > 20) return err({ type: 'invalid_policy', field: 'maxAttempts' });
  if (!Number.isSafeInteger(p.baseDelayMs) || p.baseDelayMs < 1) return err({ type: 'invalid_policy', field: 'baseDelayMs' });
  if (!Number.isSafeInteger(p.maxDelayMs) || p.maxDelayMs < p.baseDelayMs) return err({ type: 'invalid_policy', field: 'maxDelayMs' });
  return ok(p);
}

/** Delay before the attempt after `failedAttempt` (1-based): base * 2^(failedAttempt-1), capped at maxDelayMs. */
export function backoffDelay(policy: RetryPolicy, failedAttempt: number): number {
  const exp = Math.min(Math.max(failedAttempt - 1, 0), 52);
  return Math.min(policy.baseDelayMs * 2 ** exp, policy.maxDelayMs);
}
