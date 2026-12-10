// Use-cases start / stop / delete / status and notify (completion notices from the runtime and the clock).
//
// Order of work for a command: validate -> idempotency check (replay or conflict) -> load -> decide (pure)
// -> commit state and idempotency record atomically (optimistic version) -> run effects through ports.
// There is no transaction spanning the commit and the external operations: the generation on every effect and
// notice is what makes late or duplicate notices harmless (the domain refuses them).
import {
  DEFAULT_IDEMPOTENCY_TTL_MS,
  DEFAULT_RETRY_POLICY,
  checkIdempotency,
  decide,
  err,
  idempotencyStorageKey,
  initialWorkspace,
  ok,
  recordIdempotency,
  type Operation,
  type Result,
  type RetryPolicy,
  type WorkspaceEffect,
  type WorkspaceError,
  type WorkspaceEvent,
  type WorkspaceId,
  type WorkspaceInput,
} from '@katastudio/control-domain';
import { NoticeSchema, parseCommandInput, parseStatusInput, type InvalidInput } from './input.ts';
import type { Clock, SandboxRuntime, StoredWorkspace, WorkspaceRepository } from './ports.ts';
import { requestHash } from './request-hash.ts';
import { toView, type WorkspaceView } from './view.ts';

export type WorkspaceAppError =
  | InvalidInput
  /** Unknown workspace, or one owned by someone else (existence is not revealed). */
  | { readonly type: 'not_found' }
  | { readonly type: 'deleted' }
  /** 409 at the API. */
  | {
      readonly type: 'conflict';
      readonly reason: 'stop_in_progress' | 'delete_in_progress' | 'idempotency_conflict' | 'concurrent_modification';
    };

export type NoticeRejection =
  | InvalidInput
  | { readonly type: 'not_found' }
  | { readonly type: 'concurrent_modification' }
  | Extract<WorkspaceError, { type: 'deleted' | 'stale_generation' | 'unexpected_event' }>;

export interface WorkspaceServiceDeps {
  readonly repository: WorkspaceRepository;
  readonly runtime: SandboxRuntime;
  readonly clock: Clock;
  readonly policy?: RetryPolicy;
  readonly idempotencyTtlMs?: number;
}

export interface WorkspaceService {
  start(input: unknown): Promise<Result<WorkspaceView, WorkspaceAppError>>;
  stop(input: unknown): Promise<Result<WorkspaceView, WorkspaceAppError>>;
  delete(input: unknown): Promise<Result<WorkspaceView, WorkspaceAppError>>;
  status(input: unknown): Promise<Result<WorkspaceView, WorkspaceAppError>>;
  /** Called by the runtime and clock adapters with a completion notice. */
  notify(notice: unknown): Promise<Result<WorkspaceView, NoticeRejection>>;
}

/** Commits retried after an optimistic-concurrency conflict before giving up. */
const MAX_COMMIT_ATTEMPTS = 5;

export function createWorkspaceService(deps: WorkspaceServiceDeps): WorkspaceService {
  const policy = deps.policy ?? DEFAULT_RETRY_POLICY;
  const ttl = deps.idempotencyTtlMs ?? DEFAULT_IDEMPOTENCY_TTL_MS;
  const { repository, runtime, clock } = deps;

  async function runEffects(id: WorkspaceId, effects: readonly WorkspaceEffect[]): Promise<void> {
    for (const e of effects) {
      switch (e.type) {
        case 'launch':
          await submit(() => runtime.launch(id, e.generation), id, { kind: 'event', type: 'launch_failed', generation: e.generation });
          break;
        case 'terminate':
          await submit(() => runtime.terminate(id, e.generation), id, { kind: 'event', type: 'stop_failed', generation: e.generation });
          break;
        case 'remove':
          await submit(() => runtime.remove(id, e.generation), id, { kind: 'event', type: 'remove_failed', generation: e.generation });
          break;
        case 'schedule_retry':
          clock.wakeAt(id, e.generation, e.at);
          break;
        case 'reap':
          // Best effort and silent: there is no state to update, and a failure must not resurrect the stale generation.
          await runtime.reap(id, e.generation).catch(() => undefined);
          break;
      }
    }
  }

  async function submit(op: () => Promise<void>, id: WorkspaceId, onReject: WorkspaceEvent): Promise<void> {
    try {
      await op();
    } catch {
      // The operation was not submitted: record its failure (the cause is not stored; see FailureReason).
      await applyNotice(id, onReject);
    }
  }

  async function applyNotice(id: WorkspaceId, event: WorkspaceEvent): Promise<Result<WorkspaceView, NoticeRejection>> {
    for (let i = 0; i < MAX_COMMIT_ATTEMPTS; i++) {
      const stored = await repository.load(id);
      if (!stored) return err({ type: 'not_found' });
      const r = decide(stored.state, event, { now: clock.now(), policy });
      if (!r.ok) {
        if (r.error.type === 'stale_generation') await runEffects(id, r.error.compensation);
        if (r.error.type === 'conflict') throw new Error('unreachable: notices never produce command conflicts');
        return err(r.error);
      }
      if (!r.value.changed) return ok(toView(stored.state));
      const c = await repository.commit({ state: r.value.state, expectedVersion: stored.version });
      if (!c.ok) continue;
      await runEffects(id, r.value.effects);
      return ok(toView(r.value.state));
    }
    return err({ type: 'concurrent_modification' });
  }

  async function command(op: Operation, raw: unknown): Promise<Result<WorkspaceView, WorkspaceAppError>> {
    const parsed = parseCommandInput(raw);
    if (!parsed.ok) return parsed;
    const { owner, workspaceId, idempotencyKey } = parsed.value;
    const request = { owner, operation: op, key: idempotencyKey, requestHash: requestHash({ workspaceId }) };
    const storageKey = idempotencyStorageKey(request);

    for (let i = 0; i < MAX_COMMIT_ATTEMPTS; i++) {
      const now = clock.now();
      const existing = await repository.findIdempotency(storageKey);
      const idem = checkIdempotency(existing, request, now);
      if (!idem.ok) return err({ type: 'conflict', reason: 'idempotency_conflict' });
      if (idem.value.kind === 'replay') return ok(idem.value.response);

      const stored: StoredWorkspace | undefined = await repository.load(workspaceId);
      if (stored && stored.state.owner !== owner) return err({ type: 'not_found' });
      // A workspace record is created lazily by its first start; stop and delete need an existing one.
      if (!stored && op !== 'start') return err({ type: 'not_found' });
      const state = stored?.state ?? initialWorkspace(workspaceId, owner, now);
      const input: WorkspaceInput = { kind: 'command', type: op };
      const r = decide(state, input, { now, policy });
      if (!r.ok) {
        switch (r.error.type) {
          case 'deleted':
            return err({ type: 'deleted' });
          case 'conflict':
            return err({ type: 'conflict', reason: r.error.reason });
          default:
            throw new Error(`unreachable: commands never produce ${r.error.type}`);
        }
      }
      const view = toView(r.value.state);
      const c = await repository.commit({
        state: r.value.state,
        expectedVersion: stored?.version ?? null,
        idempotency: { storageKey, record: recordIdempotency(request, view, now, ttl), expectedExpiresAt: existing?.expiresAt ?? null },
      });
      if (!c.ok) continue; // someone else changed the workspace or used the key: decide again on fresh data
      await runEffects(workspaceId, r.value.effects);
      return ok(view);
    }
    return err({ type: 'conflict', reason: 'concurrent_modification' });
  }

  return {
    start: (input) => command('start', input),
    stop: (input) => command('stop', input),
    delete: (input) => command('delete', input),
    async status(raw) {
      const parsed = parseStatusInput(raw);
      if (!parsed.ok) return parsed;
      const stored = await repository.load(parsed.value.workspaceId);
      if (!stored || stored.state.owner !== parsed.value.owner) return err({ type: 'not_found' });
      return ok(toView(stored.state));
    },
    async notify(raw) {
      const parsed = NoticeSchema.safeParse(raw);
      if (!parsed.success) return err({ type: 'invalid_input', issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), code: i.code })) });
      return applyNotice(parsed.data.workspaceId as WorkspaceId, parsed.data.event);
    },
  };
}
