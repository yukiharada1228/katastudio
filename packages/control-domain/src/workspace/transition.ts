// The lifecycle state machine: (state, input, context) -> Result<Transition, WorkspaceError>. Pure: no I/O, no
// clock, no mutation. External operations come back as effects that the use-case runs through ports.
//
// Rules (design §7, ADR-002 as decided for the local edition):
// - There is no transaction spanning the stored state and the external operation. The state is stored first,
//   effects run afterwards, and every effect's completion notice carries the generation it was issued with.
// - Every command that changes the lifecycle (start, stop, delete, and each retry launch) advances the
//   generation by exactly one; all effects of that transition carry the new generation.
// - A notice whose generation is not the current one is refused (stale_generation) and the state is unchanged.
//   A stale launch_succeeded means a process may be alive that nobody owns, so the refusal carries a `reap`
//   compensation for that generation.
// - Stop and delete win over start: start during stopping/deleting is refused; stop or delete during
//   provisioning supersede the launch (its later notices become stale).
// - Once deleted, nothing transitions.
import { err, ok, type Result } from '../result.ts';
import { backoffDelay } from './backoff.ts';
import type {
  DecideContext,
  ErroredWorkspace,
  Operation,
  OwnerId,
  Transition,
  WorkspaceCommand,
  WorkspaceEffect,
  WorkspaceError,
  WorkspaceEvent,
  WorkspaceId,
  WorkspaceInput,
  WorkspaceState,
} from './types.ts';

export function initialWorkspace(id: WorkspaceId, owner: OwnerId, now: number): WorkspaceState {
  return { status: 'new', id, owner, generation: 0, updatedAt: now };
}

export function decide(state: WorkspaceState, input: WorkspaceInput, ctx: DecideContext): Result<Transition, WorkspaceError> {
  if (input.kind === 'event' && input.generation !== state.generation) {
    return err({
      type: 'stale_generation',
      current: state.generation,
      received: input.generation,
      compensation: input.type === 'launch_succeeded' ? [{ type: 'reap', generation: input.generation }] : [],
    });
  }
  if (state.status === 'deleted') return err({ type: 'deleted' });
  return input.kind === 'command' ? onCommand(state, input, ctx) : onEvent(state, input, ctx);
}

const unchanged = (state: WorkspaceState): Result<Transition, WorkspaceError> => ok({ state, effects: [], changed: false });

const moved = (state: WorkspaceState, effects: readonly WorkspaceEffect[]): Result<Transition, WorkspaceError> =>
  ok({ state, effects, changed: true });

function startLaunch(state: WorkspaceState, ctx: DecideContext, attempt: number): Result<Transition, WorkspaceError> {
  const generation = state.generation + 1;
  return moved(
    { status: 'provisioning', id: state.id, owner: state.owner, generation, updatedAt: ctx.now, attempt, phase: { kind: 'launching' } },
    [{ type: 'launch', generation }],
  );
}

function toStopping(state: WorkspaceState, ctx: DecideContext): Result<Transition, WorkspaceError> {
  const generation = state.generation + 1;
  return moved({ status: 'stopping', id: state.id, owner: state.owner, generation, updatedAt: ctx.now }, [{ type: 'terminate', generation }]);
}

function toDeleting(state: WorkspaceState, ctx: DecideContext): Result<Transition, WorkspaceError> {
  const generation = state.generation + 1;
  return moved({ status: 'deleting', id: state.id, owner: state.owner, generation, updatedAt: ctx.now }, [{ type: 'remove', generation }]);
}

function toError(state: WorkspaceState, ctx: DecideContext, reason: ErroredWorkspace['reason']): Result<Transition, WorkspaceError> {
  return moved({ status: 'error', id: state.id, owner: state.owner, generation: state.generation, updatedAt: ctx.now, reason }, []);
}

function onCommand(state: Exclude<WorkspaceState, { status: 'deleted' }>, cmd: WorkspaceCommand, ctx: DecideContext): Result<Transition, WorkspaceError> {
  const op: Operation = cmd.type;
  if (op === 'delete') return state.status === 'deleting' ? unchanged(state) : toDeleting(state, ctx);
  switch (state.status) {
    case 'new':
    case 'stopped':
      return op === 'start' ? startLaunch(state, ctx, 1) : unchanged(state);
    case 'error':
      // stop in error retries the stop: a failed stop may have left a process alive.
      return op === 'start' ? startLaunch(state, ctx, 1) : toStopping(state, ctx);
    case 'provisioning':
      // Stop always terminates, also during backoff: the failed launch may not have run at all (rejected
      // submission) and a process left by an earlier failed stop may still be alive.
      return op === 'start' ? unchanged(state) : toStopping(state, ctx);
    case 'running':
      return op === 'start' ? unchanged(state) : toStopping(state, ctx);
    case 'stopping':
      return op === 'start' ? err({ type: 'conflict', reason: 'stop_in_progress' }) : unchanged(state);
    case 'deleting':
      return err({ type: 'conflict', reason: 'delete_in_progress' });
  }
}

function onEvent(state: Exclude<WorkspaceState, { status: 'deleted' }>, ev: WorkspaceEvent, ctx: DecideContext): Result<Transition, WorkspaceError> {
  const unexpected = err<WorkspaceError>({ type: 'unexpected_event', status: state.status, event: ev.type });
  switch (state.status) {
    case 'provisioning': {
      if (state.phase.kind === 'backoff') {
        if (ev.type !== 'retry_due') return unexpected;
        return startLaunch(state, ctx, state.attempt + 1);
      }
      if (ev.type === 'launch_succeeded') {
        return moved({ status: 'running', id: state.id, owner: state.owner, generation: state.generation, updatedAt: ctx.now, since: ctx.now }, []);
      }
      if (ev.type === 'launch_failed' || ev.type === 'process_exited') {
        if (state.attempt >= ctx.policy.maxAttempts) return toError(state, ctx, { code: 'launch_failed', attempts: state.attempt });
        const at = ctx.now + backoffDelay(ctx.policy, state.attempt);
        return moved({ ...state, updatedAt: ctx.now, phase: { kind: 'backoff', retryAt: at } }, [
          { type: 'schedule_retry', generation: state.generation, at },
        ]);
      }
      return unexpected;
    }
    case 'running':
      return ev.type === 'process_exited' ? toError(state, ctx, { code: 'exited', exitCode: ev.exitCode }) : unexpected;
    case 'stopping':
      if (ev.type === 'stop_succeeded') {
        return moved({ status: 'stopped', id: state.id, owner: state.owner, generation: state.generation, updatedAt: ctx.now }, []);
      }
      return ev.type === 'stop_failed' ? toError(state, ctx, { code: 'stop_failed' }) : unexpected;
    case 'deleting':
      if (ev.type === 'remove_succeeded') {
        return moved({ status: 'deleted', id: state.id, owner: state.owner, generation: state.generation, updatedAt: ctx.now }, []);
      }
      return ev.type === 'remove_failed' ? toError(state, ctx, { code: 'remove_failed' }) : unexpected;
    case 'new':
    case 'stopped':
    case 'error':
      return unexpected;
  }
}
