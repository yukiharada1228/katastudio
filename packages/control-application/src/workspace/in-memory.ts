// In-memory ports for tests (this package's and later API tests, E04-03). Not for production use: nothing is
// persisted and no process is started. The runtime keeps a model of the live processes so that tests can check
// the effects of the lifecycle on "the PC", including late completions and crashes.
import { ok, type Generation, type IdempotencyRecord, type Instant, type Result, type WorkspaceEvent, type WorkspaceId } from '@katastudio/control-domain';
import type { Clock, CommitConflict, SandboxRuntime, StoredWorkspace, WorkspaceCommit, WorkspaceRepository } from './ports.ts';
import type { WorkspaceView } from './view.ts';

export class InMemoryWorkspaceRepository implements WorkspaceRepository {
  readonly workspaces = new Map<string, StoredWorkspace>();
  readonly idempotency = new Map<string, IdempotencyRecord<WorkspaceView>>();
  commits = 0;

  load(id: WorkspaceId): Promise<StoredWorkspace | undefined> {
    return Promise.resolve(this.workspaces.get(id));
  }

  findIdempotency(storageKey: string): Promise<IdempotencyRecord<WorkspaceView> | undefined> {
    return Promise.resolve(this.idempotency.get(storageKey));
  }

  commit(change: WorkspaceCommit): Promise<Result<{ readonly version: number }, CommitConflict>> {
    const current = this.workspaces.get(change.state.id);
    if ((current?.version ?? null) !== change.expectedVersion) return Promise.resolve({ ok: false, error: { type: 'version_conflict' } });
    if (change.idempotency && (this.idempotency.get(change.idempotency.storageKey)?.expiresAt ?? null) !== change.idempotency.expectedExpiresAt) {
      return Promise.resolve({ ok: false, error: { type: 'version_conflict' } });
    }
    const version = (current?.version ?? 0) + 1;
    this.workspaces.set(change.state.id, { state: change.state, version });
    if (change.idempotency) this.idempotency.set(change.idempotency.storageKey, change.idempotency.record);
    this.commits++;
    return Promise.resolve(ok({ version }));
  }
}

export interface Wake {
  readonly id: WorkspaceId;
  readonly generation: Generation;
  readonly at: Instant;
}

export class InMemoryClock implements Clock {
  private pending: Wake[] = [];
  private current: Instant;

  constructor(start: Instant = 0) {
    this.current = start;
  }

  now(): Instant {
    return this.current;
  }

  wakeAt(id: WorkspaceId, generation: Generation, at: Instant): void {
    this.pending.push({ id, generation, at });
  }

  /** Moves the time forward and returns the wakes now due (the caller delivers them as retry_due). */
  advance(ms: number): Wake[] {
    this.current += ms;
    const due = this.pending.filter((w) => w.at <= this.current);
    this.pending = this.pending.filter((w) => w.at > this.current);
    return due;
  }

  nextWakeAt(): Instant | undefined {
    return this.pending.reduce<Instant | undefined>((m, w) => (m === undefined || w.at < m ? w.at : m), undefined);
  }
}

export type RuntimeOperation = 'launch' | 'terminate' | 'remove';

export interface PendingOperation {
  readonly seq: number;
  readonly op: RuntimeOperation;
  readonly id: WorkspaceId;
  readonly generation: Generation;
}

/**
 * Operations are queued when submitted and completed by the test, in any order, with success or failure.
 * The model deliberately has no fencing of its own (a launch that completes late still spawns its process), so
 * that tests show the domain's stale-notice refusal and reap compensation are enough.
 */
export class InMemorySandboxRuntime implements SandboxRuntime {
  readonly pending: PendingOperation[] = [];
  /** Live process generations per workspace. */
  readonly live = new Map<string, Set<Generation>>();
  readonly calls: { op: RuntimeOperation | 'reap'; id: WorkspaceId; generation: Generation }[] = [];
  /** When set, the next submission (other than reap) is rejected, as if the supervisor were unavailable. */
  rejectNext = false;
  private seq = 0;

  private liveOf(id: WorkspaceId): Set<Generation> {
    let s = this.live.get(id);
    if (!s) this.live.set(id, (s = new Set()));
    return s;
  }

  private submit(op: RuntimeOperation, id: WorkspaceId, generation: Generation): Promise<void> {
    this.calls.push({ op, id, generation });
    if (this.rejectNext) {
      this.rejectNext = false;
      return Promise.reject(new Error('runtime unavailable'));
    }
    if (op === 'launch') this.liveOf(id).clear(); // contract: a launch first stops older processes
    this.pending.push({ seq: this.seq++, op, id, generation });
    return Promise.resolve();
  }

  launch(id: WorkspaceId, generation: Generation): Promise<void> {
    return this.submit('launch', id, generation);
  }

  terminate(id: WorkspaceId, generation: Generation): Promise<void> {
    return this.submit('terminate', id, generation);
  }

  remove(id: WorkspaceId, generation: Generation): Promise<void> {
    return this.submit('remove', id, generation);
  }

  reap(id: WorkspaceId, generation: Generation): Promise<void> {
    this.calls.push({ op: 'reap', id, generation });
    this.liveOf(id).delete(generation);
    return Promise.resolve();
  }

  /** Completes the pending operation at `index`; returns the notice the runtime would report. */
  complete(index: number, success: boolean): { id: WorkspaceId; event: WorkspaceEvent } {
    const [p] = this.pending.splice(index, 1);
    if (!p) throw new Error(`no pending operation at ${index}`);
    const live = this.liveOf(p.id);
    const g = p.generation;
    switch (p.op) {
      case 'launch':
        if (success) live.add(g);
        return { id: p.id, event: { kind: 'event', type: success ? 'launch_succeeded' : 'launch_failed', generation: g } };
      case 'terminate':
        if (success) live.clear();
        return { id: p.id, event: { kind: 'event', type: success ? 'stop_succeeded' : 'stop_failed', generation: g } };
      case 'remove':
        if (success) live.clear();
        return { id: p.id, event: { kind: 'event', type: success ? 'remove_succeeded' : 'remove_failed', generation: g } };
    }
  }

  /** Kills a live process unexpectedly; returns the notice the runtime would report. */
  crash(id: WorkspaceId, generation: Generation, exitCode: number | null): { id: WorkspaceId; event: WorkspaceEvent } {
    this.liveOf(id).delete(generation);
    return { id, event: { kind: 'event', type: 'process_exited', generation, exitCode } };
  }

  liveGenerations(id: WorkspaceId): Generation[] {
    return [...this.liveOf(id)].sort((a, b) => a - b);
  }
}
