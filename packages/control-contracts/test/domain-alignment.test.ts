// The workspace part of the contract reuses the domain (E04-01) instead of redefining it: the status list is the
// domain's, every view the use-cases can produce parses, and the types line up (checked at compile time).
import { toView, type WorkspaceView } from '@katastudio/control-application';
import { WORKSPACE_STATUSES, type FailureReason, type WorkspaceState, type WorkspaceStatus } from '@katastudio/control-domain';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { FailureReasonSchema, WorkspaceStatusSchema, WorkspaceViewSchema, type WorkspaceViewContract } from '../src/index.ts';

// Compile-time checks: a contract view is a WorkspaceView, the domain's FailureReason and the contract's agree.
type Assert<T extends true> = T;
type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export type _ViewIsUseCaseView = Assert<WorkspaceViewContract extends WorkspaceView ? true : false>;
export type _Failure = Assert<Mutual<z.infer<typeof FailureReasonSchema>, FailureReason>>;
export type _Status = Assert<Mutual<z.infer<typeof WorkspaceStatusSchema>, WorkspaceStatus>>;

const id = 'todo-app' as WorkspaceState['id'];
const owner = 'local' as WorkspaceState['owner'];
const states: WorkspaceState[] = [
  { id, owner, generation: 0, updatedAt: 0, status: 'new' },
  { id, owner, generation: 1, updatedAt: 0, status: 'provisioning', attempt: 1, phase: { kind: 'launching' } },
  { id, owner, generation: 2, updatedAt: 0, status: 'provisioning', attempt: 2, phase: { kind: 'backoff', retryAt: 5 } },
  { id, owner, generation: 2, updatedAt: 0, status: 'running', since: 0 },
  { id, owner, generation: 3, updatedAt: 0, status: 'stopping' },
  { id, owner, generation: 3, updatedAt: 0, status: 'stopped' },
  { id, owner, generation: 3, updatedAt: 0, status: 'error', reason: { code: 'launch_failed', attempts: 5 } },
  { id, owner, generation: 3, updatedAt: 0, status: 'error', reason: { code: 'exited', exitCode: null } },
  { id, owner, generation: 3, updatedAt: 0, status: 'error', reason: { code: 'exited', exitCode: 137 } },
  { id, owner, generation: 3, updatedAt: 0, status: 'error', reason: { code: 'stop_failed' } },
  { id, owner, generation: 3, updatedAt: 0, status: 'error', reason: { code: 'remove_failed' } },
  { id, owner, generation: 4, updatedAt: 0, status: 'deleting' },
  { id, owner, generation: 4, updatedAt: 0, status: 'deleted' },
];

describe('workspace contract and the E04-01 domain', () => {
  it('uses the domain status list', () => {
    expect(WorkspaceStatusSchema.options).toEqual([...WORKSPACE_STATUSES]);
  });

  it('accepts every view the use-cases produce, for every status', () => {
    expect(new Set(states.map((s) => s.status))).toEqual(new Set(WORKSPACE_STATUSES));
    for (const s of states) expect(WorkspaceViewSchema.safeParse(toView(s)).success, s.status).toBe(true);
  });

  it('does not expose the owner (single local user, AUTH-02 deferred)', () => {
    for (const s of states) expect(Object.keys(WorkspaceViewSchema.parse(toView(s)))).not.toContain('owner');
  });
});
