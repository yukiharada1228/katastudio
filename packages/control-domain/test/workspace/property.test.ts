// E04-01-AT04 (domain level): 1,000 seeded random input sequences applied to the pure transition function.
// Invariants checked after every step:
//   I1 one valid generation: the state holds a single generation; an accepted transition advances it by 0 or 1
//      and every effect it returns carries exactly that generation;
//   I2 a notice whose generation differs from the current one is refused and changes nothing;
//   I3 after deleted nothing transitions (every input is refused; the state stays the same);
//   I4 a refused input leaves the state unchanged and the input objects are never mutated (deep-frozen);
//   I5 the state is a well-formed member of the union (attempt within the policy, backoff only in provisioning).
import { describe, expect, it } from 'vitest';
import {
  WORKSPACE_STATUSES,
  decide,
  initialWorkspace,
  type OwnerId,
  type RetryPolicy,
  type WorkspaceEvent,
  type WorkspaceId,
  type WorkspaceInput,
  type WorkspaceState,
} from '../../src/index.ts';
import { rng, type Rng } from './rng.ts';

const SEQUENCES = 1_000;
const STEPS = 60;
const POLICY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 250 };
const EVENT_TYPES: readonly WorkspaceEvent['type'][] = [
  'launch_succeeded', 'launch_failed', 'process_exited', 'stop_succeeded', 'stop_failed', 'remove_succeeded', 'remove_failed', 'retry_due',
];

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

function randomInput(r: Rng, state: WorkspaceState): WorkspaceInput {
  if (r.chance(0.35)) return { kind: 'command', type: r.pick(['start', 'start', 'start', 'stop', 'stop', 'delete'] as const) };
  // Mostly the current generation (so the machine moves), sometimes older or newer ones (stale or forged).
  const generation = r.chance(0.7) ? state.generation : Math.max(0, state.generation + r.int(5) - 3);
  const type = r.pick(EVENT_TYPES);
  return type === 'process_exited'
    ? { kind: 'event', type, generation, exitCode: r.chance(0.5) ? null : r.int(256) }
    : { kind: 'event', type, generation };
}

function wellFormed(s: WorkspaceState): string | null {
  if (!WORKSPACE_STATUSES.includes(s.status)) return `unknown status ${s.status}`;
  if (!Number.isSafeInteger(s.generation) || s.generation < 0) return 'bad generation';
  if (s.status === 'provisioning' && (s.attempt < 1 || s.attempt > POLICY.maxAttempts)) return `attempt ${s.attempt} outside policy`;
  if (s.status === 'error' && s.reason.code === 'launch_failed' && s.reason.attempts !== POLICY.maxAttempts) return 'error before maxAttempts';
  if (s.status === 'new' && s.generation !== 0) return 'new with generation';
  return null;
}

describe('E04-01-AT04: invariants under arbitrary input sequences (domain)', () => {
  it(`hold for ${SEQUENCES} seeded sequences of ${STEPS} inputs`, () => {
    let accepted = 0, refused = 0, reachedDeleted = 0, stale = 0;
    for (let seed = 1; seed <= SEQUENCES; seed++) {
      const r = rng(seed);
      let state = deepFreeze(initialWorkspace('w' as WorkspaceId, 'local' as OwnerId, 0));
      let now = 0;
      for (let step = 0; step < STEPS; step++) {
        now += r.int(300);
        const input = deepFreeze(randomInput(r, state));
        const before = structuredClone(state);
        const where = `seed ${seed} step ${step} ${state.status}/g${state.generation} <- ${JSON.stringify(input)}`;
        const res = decide(state, input, { now, policy: POLICY });

        if (input.kind === 'event' && input.generation !== state.generation) {
          expect(res.ok, `I2 ${where}`).toBe(false);
          if (!res.ok) expect(res.error.type, `I2 ${where}`).toBe('stale_generation');
          stale++;
        }
        if (state.status === 'deleted') expect(res.ok, `I3 ${where}`).toBe(false);

        if (res.ok) {
          accepted++;
          const next = res.value.state;
          const step = next.generation - state.generation;
          expect(step === 0 || step === 1, `I1 generation step ${step} ${where}`).toBe(true);
          for (const e of res.value.effects) expect(e.generation, `I1 effect ${JSON.stringify(e)} ${where}`).toBe(next.generation);
          if (!res.value.changed) expect(next, `no-op returns same state ${where}`).toBe(state);
          expect(wellFormed(next), `I5 ${where}`).toBeNull();
          state = deepFreeze(next);
        } else {
          refused++;
          // Compensation only reaps the generation that was refused, never the current one.
          if (res.error.type === 'stale_generation') {
            for (const c of res.error.compensation) {
              expect(c.type).toBe('reap');
              expect(c.generation, `I2 compensation ${where}`).not.toBe(state.generation);
            }
          }
          expect(state, `I4 ${where}`).toEqual(before);
        }
      }
      if (state.status === 'deleted') reachedDeleted++;
    }
    // The generator must actually exercise the machine, not only refusals.
    expect(accepted).toBeGreaterThan(SEQUENCES * 10);
    expect(refused).toBeGreaterThan(SEQUENCES * 5);
    expect(stale).toBeGreaterThan(SEQUENCES * 5);
    expect(reachedDeleted).toBeGreaterThan(SEQUENCES / 10);
  });
});
