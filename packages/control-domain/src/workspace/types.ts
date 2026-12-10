// Types of the local dev-environment lifecycle (ADR-002 as decided for the local edition, ADR-050).
//
// A "workspace" here is not a hosted Sandbox: it is one local project's dev processes (dev server and the
// processes Studio supervises for it) on the user's own PC, started and stopped by the Studio local server
// (E06-02 implements the process supervision behind the SandboxRuntime port).
import { err, ok, type Result } from '../result.ts';

declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type WorkspaceId = Brand<string, 'WorkspaceId'>;
export type OwnerId = Brand<string, 'OwnerId'>;
/** Epoch milliseconds, always from the Clock port (the domain never reads the time itself). */
export type Instant = number;
/** Monotonically increasing per workspace. Every external operation and its completion notice carries one. */
export type Generation = number;

export const WORKSPACE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const OWNER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export type InvalidId = { readonly type: 'invalid_id'; readonly field: 'workspaceId' | 'owner' };

export function parseWorkspaceId(raw: string): Result<WorkspaceId, InvalidId> {
  return WORKSPACE_ID_PATTERN.test(raw) ? ok(raw as WorkspaceId) : err({ type: 'invalid_id', field: 'workspaceId' });
}

export function parseOwnerId(raw: string): Result<OwnerId, InvalidId> {
  return OWNER_ID_PATTERN.test(raw) ? ok(raw as OwnerId) : err({ type: 'invalid_id', field: 'owner' });
}

/**
 * Why a workspace is in `error`. Codes and numbers only: runtime messages (which may hold paths, stack traces
 * or secrets printed by the user's app) never enter the domain state.
 */
export type FailureReason =
  | { readonly code: 'launch_failed'; readonly attempts: number }
  | { readonly code: 'exited'; readonly exitCode: number | null }
  | { readonly code: 'stop_failed' }
  | { readonly code: 'remove_failed' };

interface Base {
  readonly id: WorkspaceId;
  readonly owner: OwnerId;
  readonly generation: Generation;
  readonly updatedAt: Instant;
}

export type LaunchPhase =
  | { readonly kind: 'launching' }
  | { readonly kind: 'backoff'; readonly retryAt: Instant };

export type NewWorkspace = Base & { readonly status: 'new' };
export type ProvisioningWorkspace = Base & {
  readonly status: 'provisioning';
  /** 1-based launch attempt within this start. */
  readonly attempt: number;
  readonly phase: LaunchPhase;
};
export type RunningWorkspace = Base & { readonly status: 'running'; readonly since: Instant };
export type StoppingWorkspace = Base & { readonly status: 'stopping' };
export type StoppedWorkspace = Base & { readonly status: 'stopped' };
export type ErroredWorkspace = Base & { readonly status: 'error'; readonly reason: FailureReason };
export type DeletingWorkspace = Base & { readonly status: 'deleting' };
export type DeletedWorkspace = Base & { readonly status: 'deleted' };

export type WorkspaceState =
  | NewWorkspace
  | ProvisioningWorkspace
  | RunningWorkspace
  | StoppingWorkspace
  | StoppedWorkspace
  | ErroredWorkspace
  | DeletingWorkspace
  | DeletedWorkspace;

export type WorkspaceStatus = WorkspaceState['status'];

export const WORKSPACE_STATUSES: readonly WorkspaceStatus[] = [
  'new', 'provisioning', 'running', 'stopping', 'stopped', 'error', 'deleting', 'deleted',
];

/** User commands. */
export type Operation = 'start' | 'stop' | 'delete';
export type WorkspaceCommand = { readonly kind: 'command'; readonly type: Operation };

/** Completion notices from the runtime and the clock. Each carries the generation of the effect it answers. */
export type WorkspaceEvent =
  | { readonly kind: 'event'; readonly type: 'launch_succeeded'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'launch_failed'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'process_exited'; readonly generation: Generation; readonly exitCode: number | null }
  | { readonly kind: 'event'; readonly type: 'stop_succeeded'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'stop_failed'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'remove_succeeded'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'remove_failed'; readonly generation: Generation }
  | { readonly kind: 'event'; readonly type: 'retry_due'; readonly generation: Generation };

export type WorkspaceInput = WorkspaceCommand | WorkspaceEvent;

/**
 * External operations the domain asks for. The use-case executes them through ports after the new state is
 * stored. Every effect except `reap` produces exactly one completion notice with the same generation.
 */
export type WorkspaceEffect =
  /** Start the dev processes as `generation`; answer launch_succeeded / launch_failed. */
  | { readonly type: 'launch'; readonly generation: Generation }
  /** Stop every dev process of the workspace; answer stop_succeeded / stop_failed. */
  | { readonly type: 'terminate'; readonly generation: Generation }
  /** Stop every dev process and release Studio's runtime resources (ports, logs); answer remove_*. Never deletes the user's source files. */
  | { readonly type: 'remove'; readonly generation: Generation }
  /** Wake the workspace at `at` with retry_due. */
  | { readonly type: 'schedule_retry'; readonly generation: Generation; readonly at: Instant }
  /** Compensation: stop the process of an older (stale) generation only. Produces no notice. */
  | { readonly type: 'reap'; readonly generation: Generation };

export type WorkspaceError =
  /** The workspace is deleted; nothing applies any more. */
  | { readonly type: 'deleted' }
  /** Stop and delete win over start (and delete over stop): the command is refused, not queued. */
  | { readonly type: 'conflict'; readonly reason: 'stop_in_progress' | 'delete_in_progress' }
  /** A notice for a generation other than the current one. The state is unchanged; run `compensation`. */
  | {
      readonly type: 'stale_generation';
      readonly current: Generation;
      readonly received: Generation;
      readonly compensation: readonly WorkspaceEffect[];
    }
  /** A notice for the current generation that does not fit the current status (e.g. a duplicate). */
  | { readonly type: 'unexpected_event'; readonly status: WorkspaceStatus; readonly event: WorkspaceEvent['type'] };

export interface Transition {
  readonly state: WorkspaceState;
  readonly effects: readonly WorkspaceEffect[];
  /** false when the input was accepted as a no-op (idempotent command); the state is then the same object. */
  readonly changed: boolean;
}

export interface RetryPolicy {
  /** Launch attempts per start, including the first. */
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

export interface DecideContext {
  readonly now: Instant;
  readonly policy: RetryPolicy;
}
