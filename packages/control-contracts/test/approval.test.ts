// Approval tokens for dangerous DB changes: issue, verify, single use, binding to planDigest / project / generation.
import { describe, expect, it } from 'vitest';
import { DEFAULT_APPROVAL_TTL_MS, PROCEDURES, decideApprovalConsume, type ApprovalRecord } from '../src/index.ts';

const binding = { projectId: 'todo-app', generation: 3, planDigest: `sha256:${'d'.repeat(64)}` };
const record: ApprovalRecord = { approvalId: 'appr_test_01', binding, expiresAt: 1000 + DEFAULT_APPROVAL_TTL_MS, usedAt: null };

describe('decideApprovalConsume', () => {
  it('accepts the exact binding once and marks the token used', () => {
    const d = decideApprovalConsume(record, binding, 2000);
    expect(d.ok).toBe(true);
    expect(d.record?.usedAt).toBe(2000);
    const again = decideApprovalConsume(d.record, binding, 2001);
    expect(again).toMatchObject({ ok: false, reason: 'approval_used' });
  });

  it.each([
    ['projectId', { ...binding, projectId: 'other-app' }],
    ['generation', { ...binding, generation: 4 }],
    ['planDigest', { ...binding, planDigest: `sha256:${'e'.repeat(64)}` }],
  ])('rejects another %s and burns the token', (_field, other) => {
    const d = decideApprovalConsume(record, other, 2000);
    expect(d).toMatchObject({ ok: false, reason: 'approval_mismatch' });
    expect(decideApprovalConsume(d.record, binding, 2001)).toMatchObject({ ok: false, reason: 'approval_used' });
  });

  it('rejects an expired token (at expiresAt exactly) and an unknown one', () => {
    expect(decideApprovalConsume(record, binding, record.expiresAt)).toMatchObject({ ok: false, reason: 'approval_expired' });
    expect(decideApprovalConsume(record, binding, record.expiresAt - 1).ok).toBe(true);
    expect(decideApprovalConsume(undefined, binding, 0)).toMatchObject({ ok: false, reason: 'unknown' });
  });

  it('carries the token only in POST bodies (both procedures are mutations)', () => {
    expect(PROCEDURES['dbApproval.issue'].type).toBe('mutation');
    expect(PROCEDURES['dbApproval.consume'].type).toBe('mutation');
  });

  it('rejects malformed tokens and digests at the input schema', () => {
    const input = PROCEDURES['dbApproval.consume'].input;
    expect(input.safeParse({ ...binding, token: 'A'.repeat(43) }).success).toBe(true);
    expect(input.safeParse({ ...binding, token: 'A'.repeat(42) }).success).toBe(false);
    expect(input.safeParse({ ...binding, token: 'A'.repeat(43), planDigest: 'sha1:abc' }).success).toBe(false);
  });
});
