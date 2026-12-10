import type { FailureReason, Generation, Instant, WorkspaceState, WorkspaceStatus } from '@katastudio/control-domain';

/** What the use-cases return to the API (E04-03). The owner is not included. */
export interface WorkspaceView {
  readonly workspaceId: string;
  readonly status: WorkspaceStatus;
  readonly generation: Generation;
  readonly attempt?: number;
  readonly retryAt?: Instant;
  readonly reason?: FailureReason;
}

export function toView(s: WorkspaceState): WorkspaceView {
  const base = { workspaceId: s.id, status: s.status, generation: s.generation };
  switch (s.status) {
    case 'provisioning':
      return s.phase.kind === 'backoff' ? { ...base, attempt: s.attempt, retryAt: s.phase.retryAt } : { ...base, attempt: s.attempt };
    case 'error':
      return { ...base, reason: s.reason };
    default:
      return base;
  }
}
