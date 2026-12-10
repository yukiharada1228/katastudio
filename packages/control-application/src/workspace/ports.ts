// Ports of the lifecycle use-cases. Concrete adapters are wired only in the composition root (Studio's local
// server, E04-03 / E06-02); this package never imports them.
import type {
  Generation,
  IdempotencyRecord,
  Instant,
  Result,
  WorkspaceId,
  WorkspaceState,
} from '@katastudio/control-domain';
import type { WorkspaceView } from './view.ts';

/**
 * The dev processes of a local project (ADR-050: on the user's PC, supervised by Studio's local server; not a
 * hosted sandbox). Each method only submits the operation: the outcome is reported later by calling
 * `WorkspaceService.notify` with a notice carrying the same generation. A rejected promise means the operation
 * was not submitted; the use-case then records the failure notice itself.
 *
 * Contract for adapters:
 * - launch(id, g): first stops any older process of the workspace, then starts the processes as generation g;
 *   reports launch_succeeded(g) when ready or launch_failed(g). An exit before ready may be reported as
 *   process_exited(g). An unexpected exit after ready is process_exited(g).
 * - terminate(id, g): stops every process of the workspace; reports stop_succeeded(g) / stop_failed(g).
 * - remove(id, g): stops every process and releases Studio's runtime resources for the workspace (port
 *   reservations, logs). It never deletes the user's project files. Reports remove_succeeded(g) / remove_failed(g).
 * - reap(id, g): stops the process of generation g only, if any. Reports nothing. Used as compensation when a
 *   launch completes after it was superseded.
 * Messages from the processes (stderr, stack traces) are not reported through these notices.
 */
export interface SandboxRuntime {
  launch(id: WorkspaceId, generation: Generation): Promise<void>;
  terminate(id: WorkspaceId, generation: Generation): Promise<void>;
  remove(id: WorkspaceId, generation: Generation): Promise<void>;
  reap(id: WorkspaceId, generation: Generation): Promise<void>;
}

/** Time and timers. `wakeAt` must eventually call `WorkspaceService.notify` with retry_due(generation). */
export interface Clock {
  now(): Instant;
  wakeAt(id: WorkspaceId, generation: Generation, at: Instant): void;
}

export interface StoredWorkspace {
  readonly state: WorkspaceState;
  /** Optimistic concurrency token, incremented by every successful commit. */
  readonly version: number;
}

export interface IdempotencyWrite {
  readonly storageKey: string;
  readonly record: IdempotencyRecord<WorkspaceView>;
  /** expiresAt of the record read before deciding, or null if there was none (compare-and-set). */
  readonly expectedExpiresAt: number | null;
}

export interface WorkspaceCommit {
  readonly state: WorkspaceState;
  /** null when the workspace did not exist yet. */
  readonly expectedVersion: number | null;
  readonly idempotency?: IdempotencyWrite;
}

export type CommitConflict = { readonly type: 'version_conflict' };

export interface WorkspaceRepository {
  load(id: WorkspaceId): Promise<StoredWorkspace | undefined>;
  findIdempotency(storageKey: string): Promise<IdempotencyRecord<WorkspaceView> | undefined>;
  /**
   * Stores the state and (optionally) the idempotency record atomically. Fails with version_conflict, storing
   * nothing, when the stored version or the stored record differs from what the caller read.
   */
  commit(change: WorkspaceCommit): Promise<Result<{ readonly version: number }, CommitConflict>>;
}
