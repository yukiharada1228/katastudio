import { describe, expect, it } from 'vitest';
import {
  checkIdempotency,
  idempotencyStorageKey,
  parseIdempotencyKey,
  parseRequestHash,
  recordIdempotency,
  type IdempotencyKey,
  type IdempotentRequest,
  type OwnerId,
  type RequestHash,
} from '../../src/index.ts';

const H1 = `sha256:${'1'.repeat(64)}` as RequestHash;
const H2 = `sha256:${'2'.repeat(64)}` as RequestHash;
const req = (over: Partial<IdempotentRequest> = {}): IdempotentRequest => ({
  owner: 'local' as OwnerId,
  operation: 'start',
  key: 'key-0001' as IdempotencyKey,
  requestHash: H1,
  ...over,
});

describe('idempotency rule', () => {
  it('fresh without a record, replay with the same hash, conflict with another hash', () => {
    expect(checkIdempotency(undefined, req(), 0)).toEqual({ ok: true, value: { kind: 'fresh' } });
    const rec = recordIdempotency(req(), { generation: 1 }, 0, 1_000);
    expect(checkIdempotency(rec, req(), 999)).toEqual({ ok: true, value: { kind: 'replay', response: { generation: 1 } } });
    expect(checkIdempotency(rec, req({ requestHash: H2 }), 999)).toEqual({ ok: false, error: { type: 'idempotency_conflict' } });
  });

  it('an expired record frees the key', () => {
    const rec = recordIdempotency(req(), 'r', 0, 1_000);
    expect(checkIdempotency(rec, req({ requestHash: H2 }), 1_000)).toEqual({ ok: true, value: { kind: 'fresh' } });
  });

  it('records of another owner or operation are never served', () => {
    const rec = recordIdempotency(req(), 'r', 0, 1_000);
    expect(checkIdempotency(rec, req({ owner: 'other' as OwnerId }), 1)).toEqual({ ok: true, value: { kind: 'fresh' } });
    expect(checkIdempotency(rec, req({ operation: 'stop' }), 1)).toEqual({ ok: true, value: { kind: 'fresh' } });
    expect(idempotencyStorageKey(req())).not.toBe(idempotencyStorageKey(req({ operation: 'stop' })));
    expect(idempotencyStorageKey(req())).not.toBe(idempotencyStorageKey(req({ owner: 'other' as OwnerId })));
  });

  it('validates keys and hashes', () => {
    expect(parseIdempotencyKey('0f9d2c1e-aaaa-bbbb').ok).toBe(true);
    for (const bad of ['short', 'has space here', 'a/b/c/d/e/f', 'x'.repeat(129)]) expect(parseIdempotencyKey(bad).ok, bad).toBe(false);
    expect(parseRequestHash(H1).ok).toBe(true);
    expect(parseRequestHash('sha256:XYZ').ok).toBe(false);
  });
});
