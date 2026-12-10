// Idempotency rule (design §9 `idempotency_keys`: owner_id, operation, key, request_hash, result, expires_at).
//
// A record is scoped by (owner, operation, key). Within its lifetime:
// - the same request hash replays the stored response (the operation is not run again);
// - a different request hash is a conflict (HTTP 409 at the API, E04-03);
// - after expiry the key is free again.
// Only successful responses are recorded; a refused request can be retried with the same key.
import { err, ok, type Result } from '../result.ts';
import type { Instant, Operation, OwnerId } from './types.ts';

declare const brand: unique symbol;
export type IdempotencyKey = string & { readonly [brand]: 'IdempotencyKey' };
export type RequestHash = string & { readonly [brand]: 'RequestHash' };

/** Client-chosen key: 8 to 128 characters of a URL-safe alphabet (UUIDs, ULIDs and similar fit). */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
export const REQUEST_HASH_PATTERN = /^sha256:[0-9a-f]{64}$/;
/** Initial value; long enough to cover a browser retrying after a sleep, short enough to keep the table small. */
export const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export type InvalidIdempotency = { readonly type: 'invalid_idempotency'; readonly field: 'key' | 'requestHash' };

export function parseIdempotencyKey(raw: string): Result<IdempotencyKey, InvalidIdempotency> {
  return IDEMPOTENCY_KEY_PATTERN.test(raw) ? ok(raw as IdempotencyKey) : err({ type: 'invalid_idempotency', field: 'key' });
}

export function parseRequestHash(raw: string): Result<RequestHash, InvalidIdempotency> {
  return REQUEST_HASH_PATTERN.test(raw) ? ok(raw as RequestHash) : err({ type: 'invalid_idempotency', field: 'requestHash' });
}

export interface IdempotencyScope {
  readonly owner: OwnerId;
  readonly operation: Operation;
  readonly key: IdempotencyKey;
}

export interface IdempotentRequest extends IdempotencyScope {
  readonly requestHash: RequestHash;
}

export interface IdempotencyRecord<R> extends IdempotentRequest {
  readonly response: R;
  readonly expiresAt: Instant;
}

export type IdempotencyDecision<R> = { readonly kind: 'fresh' } | { readonly kind: 'replay'; readonly response: R };

export type IdempotencyConflict = { readonly type: 'idempotency_conflict' };

/** The storage key of a scope. Components are validated patterns without '/', so the join is unambiguous. */
export function idempotencyStorageKey(scope: IdempotencyScope): string {
  return `${scope.owner}/${scope.operation}/${scope.key}`;
}

export function checkIdempotency<R>(
  existing: IdempotencyRecord<R> | undefined,
  request: IdempotentRequest,
  now: Instant,
): Result<IdempotencyDecision<R>, IdempotencyConflict> {
  if (!existing || existing.expiresAt <= now) return ok({ kind: 'fresh' });
  // A record from another scope must never be served (defence in depth: the storage key already includes the scope).
  if (existing.owner !== request.owner || existing.operation !== request.operation || existing.key !== request.key) {
    return ok({ kind: 'fresh' });
  }
  if (existing.requestHash !== request.requestHash) return err({ type: 'idempotency_conflict' });
  return ok({ kind: 'replay', response: existing.response });
}

export function recordIdempotency<R>(request: IdempotentRequest, response: R, now: Instant, ttlMs: number): IdempotencyRecord<R> {
  return { owner: request.owner, operation: request.operation, key: request.key, requestHash: request.requestHash, response, expiresAt: now + ttlMs };
}
