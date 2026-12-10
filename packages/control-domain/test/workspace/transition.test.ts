import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETRY_POLICY,
  backoffDelay,
  decide,
  initialWorkspace,
  parseOwnerId,
  parseRetryPolicy,
  parseWorkspaceId,
  type DecideContext,
  type Operation,
  type OwnerId,
  type WorkspaceEffect,
  type WorkspaceEvent,
  type WorkspaceId,
  type WorkspaceInput,
  type WorkspaceState,
} from '../../src/index.ts';

const ID = 'demo-app' as WorkspaceId;
const OWNER = 'local' as OwnerId;
const ctx = (now = 1_000): DecideContext => ({ now, policy: DEFAULT_RETRY_POLICY });
const cmd = (type: Operation): WorkspaceInput => ({ kind: 'command', type });
const ev = (type: Exclude<WorkspaceEvent['type'], 'process_exited'>, generation: number): WorkspaceInput => ({ kind: 'event', type, generation });
const exited = (generation: number, exitCode: number | null = 1): WorkspaceInput => ({ kind: 'event', type: 'process_exited', generation, exitCode });

/** Applies inputs that must all succeed; returns the final state and the effects of the last step. */
function run(state: WorkspaceState, inputs: WorkspaceInput[], now = 1_000): { state: WorkspaceState; effects: readonly WorkspaceEffect[] } {
  let effects: readonly WorkspaceEffect[] = [];
  for (const input of inputs) {
    const r = decide(state, input, ctx(now));
    if (!r.ok) throw new Error(`unexpected ${JSON.stringify(r.error)} for ${JSON.stringify(input)} in ${state.status}`);
    state = r.value.state;
    effects = r.value.effects;
  }
  return { state, effects };
}

const fresh = () => initialWorkspace(ID, OWNER, 0);
const running = () => run(fresh(), [cmd('start'), ev('launch_succeeded', 1)]).state;

describe('ids', () => {
  it('accepts and rejects workspace and owner ids', () => {
    expect(parseWorkspaceId('demo-app').ok).toBe(true);
    for (const bad of ['', 'Demo', '-x', 'a/b', 'a'.repeat(64), '../x']) expect(parseWorkspaceId(bad).ok, bad).toBe(false);
    expect(parseOwnerId('local').ok).toBe(true);
    for (const bad of ['', 'a b', 'a/b', 'x'.repeat(65)]) expect(parseOwnerId(bad).ok, bad).toBe(false);
  });
});

describe('normal: new -> running -> stopped -> running', () => {
  it('transitions with one generation step per lifecycle command', () => {
    let s = fresh();
    let r = run(s, [cmd('start')]);
    expect(r.state).toMatchObject({ status: 'provisioning', generation: 1, attempt: 1, phase: { kind: 'launching' } });
    expect(r.effects).toEqual([{ type: 'launch', generation: 1 }]);
    s = run(r.state, [ev('launch_succeeded', 1)]).state;
    expect(s).toMatchObject({ status: 'running', generation: 1 });
    r = run(s, [cmd('stop')]);
    expect(r.state).toMatchObject({ status: 'stopping', generation: 2 });
    expect(r.effects).toEqual([{ type: 'terminate', generation: 2 }]);
    s = run(r.state, [ev('stop_succeeded', 2)]).state;
    expect(s).toMatchObject({ status: 'stopped', generation: 2 });
    r = run(s, [cmd('start')]);
    expect(r.effects).toEqual([{ type: 'launch', generation: 3 }]);
    s = run(r.state, [ev('launch_succeeded', 3)]).state;
    expect(s).toMatchObject({ status: 'running', generation: 3 });
  });

  it('delete: running -> deleting -> deleted', () => {
    const r = run(running(), [cmd('delete')]);
    expect(r.state).toMatchObject({ status: 'deleting', generation: 2 });
    expect(r.effects).toEqual([{ type: 'remove', generation: 2 }]);
    expect(run(r.state, [ev('remove_succeeded', 2)]).state).toMatchObject({ status: 'deleted', generation: 2 });
  });

  it('repeated commands are accepted as no-ops without effects', () => {
    const s = running();
    const r = decide(s, cmd('start'), ctx());
    expect(r.ok && r.value).toEqual({ state: s, effects: [], changed: false });
    const stopped = run(s, [cmd('stop'), ev('stop_succeeded', 2)]).state;
    const again = decide(stopped, cmd('stop'), ctx());
    expect(again.ok && again.value.changed).toBe(false);
  });
});

describe('E04-01-AT01: stale completion notices', () => {
  it('a generation=2 notice is refused on a running workspace with generation=3, state unchanged', () => {
    const s = run(fresh(), [cmd('start'), ev('launch_succeeded', 1), cmd('stop'), ev('stop_succeeded', 2), cmd('start'), ev('launch_succeeded', 3)]).state;
    expect(s).toMatchObject({ status: 'running', generation: 3 });
    const before = structuredClone(s);
    for (const type of ['launch_succeeded', 'launch_failed', 'stop_succeeded', 'stop_failed', 'remove_succeeded', 'remove_failed', 'retry_due'] as const) {
      const r = decide(s, ev(type, 2), ctx(9_999));
      expect(r.ok, type).toBe(false);
      if (!r.ok) expect(r.error).toMatchObject({ type: 'stale_generation', current: 3, received: 2 });
    }
    expect(decide(s, exited(2), ctx()).ok).toBe(false);
    expect(s).toEqual(before);
  });

  it('a stale launch_succeeded carries a reap compensation for that generation only', () => {
    const s = run(fresh(), [cmd('start'), cmd('stop')]).state; // launch(1) superseded by terminate(2)
    const r = decide(s, ev('launch_succeeded', 1), ctx());
    expect(r).toEqual({ ok: false, error: { type: 'stale_generation', current: 2, received: 1, compensation: [{ type: 'reap', generation: 1 }] } });
    const f = decide(s, ev('launch_failed', 1), ctx());
    expect(!f.ok && f.error.type === 'stale_generation' && f.error.compensation).toEqual([]);
  });

  it('a notice from a future generation is refused as well', () => {
    const r = decide(running(), ev('launch_succeeded', 7), ctx());
    expect(!r.ok && r.error.type).toBe('stale_generation');
  });

  it('a duplicate notice of the current generation is refused as unexpected', () => {
    const r = decide(running(), ev('launch_succeeded', 1), ctx());
    expect(r).toEqual({ ok: false, error: { type: 'unexpected_event', status: 'running', event: 'launch_succeeded' } });
  });
});

describe('edge: stop and delete win over start', () => {
  it('start during stopping is refused', () => {
    const s = run(running(), [cmd('stop')]).state;
    expect(decide(s, cmd('start'), ctx())).toEqual({ ok: false, error: { type: 'conflict', reason: 'stop_in_progress' } });
  });

  it('start and stop during deleting are refused', () => {
    const s = run(running(), [cmd('delete')]).state;
    expect(decide(s, cmd('start'), ctx())).toEqual({ ok: false, error: { type: 'conflict', reason: 'delete_in_progress' } });
    expect(decide(s, cmd('stop'), ctx())).toEqual({ ok: false, error: { type: 'conflict', reason: 'delete_in_progress' } });
    expect(decide(s, cmd('delete'), ctx()).ok).toBe(true);
  });

  it('delete during provisioning supersedes the launch', () => {
    const p = run(fresh(), [cmd('start')]).state;
    const r = run(p, [cmd('delete')]);
    expect(r.state).toMatchObject({ status: 'deleting', generation: 2 });
    expect(r.effects).toEqual([{ type: 'remove', generation: 2 }]);
    // The in-flight launch completes late: refused, and its process is reaped.
    const late = decide(r.state, ev('launch_succeeded', 1), ctx());
    expect(!late.ok && late.error.type === 'stale_generation' && late.error.compensation).toEqual([{ type: 'reap', generation: 1 }]);
  });

  it('delete during stopping supersedes the stop', () => {
    const s = run(running(), [cmd('stop'), cmd('delete')]);
    expect(s.state).toMatchObject({ status: 'deleting', generation: 3 });
    expect(decide(s.state, ev('stop_succeeded', 2), ctx()).ok).toBe(false);
  });

  it('stop during backoff cancels the retry and still terminates (a process of an earlier failed stop may be alive)', () => {
    const b = run(fresh(), [cmd('start'), ev('launch_failed', 1)]).state;
    const r = run(b, [cmd('stop')]);
    expect(r.state).toMatchObject({ status: 'stopping', generation: 2 });
    expect(r.effects).toEqual([{ type: 'terminate', generation: 2 }]);
    expect(decide(r.state, ev('retry_due', 1), ctx()).ok).toBe(false);
  });

  it('nothing transitions after deleted', () => {
    const d = run(running(), [cmd('delete'), ev('remove_succeeded', 2)]).state;
    for (const op of ['start', 'stop', 'delete'] as const) expect(decide(d, cmd(op), ctx())).toEqual({ ok: false, error: { type: 'deleted' } });
    expect(decide(d, ev('launch_succeeded', 2), ctx())).toEqual({ ok: false, error: { type: 'deleted' } });
  });
});

describe('failure: exponential backoff up to the limit, then error', () => {
  it('retries with doubling delays and moves to error after maxAttempts', () => {
    const policy = { maxAttempts: 4, baseDelayMs: 500, maxDelayMs: 1_500 };
    let s = decideOk(fresh(), cmd('start'), 0, policy).state;
    let now = 0;
    const delays: number[] = [];
    for (let attempt = 1; attempt <= 3; attempt++) {
      const failed = decideOk(s, ev('launch_failed', s.generation), now, policy);
      expect(failed.state).toMatchObject({ status: 'provisioning', attempt, phase: { kind: 'backoff' } });
      const sched = failed.effects[0];
      if (sched?.type !== 'schedule_retry') throw new Error('expected schedule_retry');
      delays.push(sched.at - now);
      now = sched.at;
      const retried = decideOk(failed.state, ev('retry_due', failed.state.generation), now, policy);
      expect(retried.effects).toEqual([{ type: 'launch', generation: failed.state.generation + 1 }]);
      s = retried.state;
    }
    expect(delays).toEqual([500, 1_000, 1_500]);
    const last = decideOk(s, ev('launch_failed', s.generation), now, policy);
    expect(last.state).toMatchObject({ status: 'error', reason: { code: 'launch_failed', attempts: 4 }, generation: 4 });
    expect(last.effects).toEqual([]);
    // error -> start begins a new series from attempt 1
    expect(decideOk(last.state, cmd('start'), now, policy).state).toMatchObject({ status: 'provisioning', attempt: 1, generation: 5 });
  });

  it('backoffDelay doubles and caps; policies are validated', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((a) => backoffDelay(DEFAULT_RETRY_POLICY, a))).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(backoffDelay(DEFAULT_RETRY_POLICY, 10_000)).toBe(30_000);
    expect(parseRetryPolicy(DEFAULT_RETRY_POLICY).ok).toBe(true);
    expect(parseRetryPolicy({ maxAttempts: 0, baseDelayMs: 1, maxDelayMs: 1 }).ok).toBe(false);
    expect(parseRetryPolicy({ maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 5 }).ok).toBe(false);
    expect(parseRetryPolicy({ maxAttempts: 3, baseDelayMs: 1.5, maxDelayMs: 5 }).ok).toBe(false);
  });

  it('a crash while running is recorded as error with the exit code only', () => {
    const r = decideOk(running(), exited(1, 137), 5);
    expect(r.state).toMatchObject({ status: 'error', reason: { code: 'exited', exitCode: 137 } });
  });

  it('a failed stop or remove is an error; stop in error retries the stop', () => {
    const e = run(running(), [cmd('stop'), ev('stop_failed', 2)]).state;
    expect(e).toMatchObject({ status: 'error', reason: { code: 'stop_failed' } });
    expect(run(e, [cmd('stop')]).effects).toEqual([{ type: 'terminate', generation: 3 }]);
    const re = run(running(), [cmd('delete'), ev('remove_failed', 2)]).state;
    expect(re).toMatchObject({ status: 'error', reason: { code: 'remove_failed' } });
    expect(run(re, [cmd('delete')]).effects).toEqual([{ type: 'remove', generation: 3 }]);
  });
});

function decideOk(state: WorkspaceState, input: WorkspaceInput, now: number, policy = DEFAULT_RETRY_POLICY) {
  const r = decide(state, input, { now, policy });
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}
