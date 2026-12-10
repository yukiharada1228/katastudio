// E04-01-AT04 (use-case level): 1,000 seeded random operation sequences against the use-cases with in-memory
// ports. The runtime completes operations in any order, with failures, duplicate and forged notices, crashes,
// rejected submissions and timer wakes, on two workspaces that share idempotency keys.
//
// Invariants after every step:
//   one valid generation: the stored generation never decreases, and no live process has a generation newer
//     than the stored one (a process is only started for a generation the state has issued);
//   deleted is final: once deleted, the status and generation never change again.
// Invariants after draining (all pending operations succeed, all timers fire):
//   no transient status remains (provisioning, stopping, deleting);
//   at most one live process per workspace; running <=> exactly the current generation is live;
//   new / stopped / deleted have no live process.
import type { Generation, WorkspaceId, WorkspaceState } from '@katastudio/control-domain';
import { describe, expect, it } from 'vitest';
import { cmd, harness, type Harness } from './harness.ts';
import { rng, type Rng } from './rng.ts';

const SEQUENCES = 1_000;
const STEPS = 40;
const IDS = ['app-a', 'app-b'] as WorkspaceId[];
const POLICY = { maxAttempts: 3, baseDelayMs: 50, maxDelayMs: 120 };

interface Track {
  maxGeneration: Map<string, number>;
  deletedAt: Map<string, Generation>;
  delivered: { id: WorkspaceId; event: unknown }[];
  keys: { key: string; op: 'start' | 'stop' | 'delete'; id: WorkspaceId }[];
}

async function stateOf(h: Harness, id: WorkspaceId): Promise<WorkspaceState | undefined> {
  return (await h.repo.load(id))?.state;
}

async function step(r: Rng, h: Harness, t: Track): Promise<string> {
  const id = r.pick(IDS);
  const roll = r.int(100);
  if (roll < 30) {
    const op = r.pick(['start', 'start', 'start', 'stop', 'stop', 'delete'] as const);
    // Reuse an earlier key sometimes: same op and workspace -> replay; other workspace -> conflict.
    const reuse = t.keys.length > 0 && r.chance(0.25) ? r.pick(t.keys) : undefined;
    const key = reuse && reuse.op === op ? reuse.key : `key-${t.keys.length}-${r.int(1e9)}`;
    if (!reuse || reuse.op !== op) t.keys.push({ key, op, id });
    await h.service[op](cmd(key, id));
    return `${op} ${id} ${key}`;
  }
  if (roll < 65 && h.runtime.pending.length > 0) {
    const i = r.int(h.runtime.pending.length);
    const success = r.chance(0.75);
    const n = h.runtime.complete(i, success);
    t.delivered.push(n);
    await h.service.notify({ workspaceId: n.id, event: n.event });
    return `complete ${JSON.stringify(n)}`;
  }
  if (roll < 72 && t.delivered.length > 0) {
    const n = r.pick(t.delivered); // duplicate delivery
    await h.service.notify({ workspaceId: n.id, event: n.event });
    return `duplicate ${JSON.stringify(n)}`;
  }
  if (roll < 77) {
    const s = await stateOf(h, id);
    const g = Math.max(0, (s?.generation ?? 0) + r.int(5) - 3);
    const type = r.pick(['launch_succeeded', 'launch_failed', 'stop_succeeded', 'remove_succeeded', 'retry_due'] as const);
    await h.service.notify({ workspaceId: id, event: { kind: 'event', type, generation: g } });
    return `forged ${id} ${type} g${g}`;
  }
  if (roll < 82) {
    const live = h.runtime.liveGenerations(id);
    if (live.length > 0) {
      const n = h.runtime.crash(id, r.pick(live), r.chance(0.5) ? null : 1);
      await h.service.notify({ workspaceId: n.id, event: n.event });
      return `crash ${JSON.stringify(n)}`;
    }
  }
  if (roll < 87) {
    h.runtime.rejectNext = true;
    return 'reject next submission';
  }
  await h.advance(r.int(150));
  return 'advance';
}

async function checkStep(h: Harness, t: Track, where: string): Promise<void> {
  for (const id of IDS) {
    const s = await stateOf(h, id);
    if (!s) continue;
    const prev = t.maxGeneration.get(id) ?? 0;
    expect(s.generation, `generation decreased ${id} ${where}`).toBeGreaterThanOrEqual(prev);
    t.maxGeneration.set(id, s.generation);
    for (const g of h.runtime.liveGenerations(id)) expect(g, `live process from the future ${id} ${where}`).toBeLessThanOrEqual(s.generation);
    const deletedAt = t.deletedAt.get(id);
    if (deletedAt !== undefined) {
      expect(s.status, `left deleted ${id} ${where}`).toBe('deleted');
      expect(s.generation, `deleted generation changed ${id} ${where}`).toBe(deletedAt);
    } else if (s.status === 'deleted') t.deletedAt.set(id, s.generation);
  }
}

async function drain(h: Harness): Promise<void> {
  h.runtime.rejectNext = false;
  for (let i = 0; i < 200; i++) {
    if (h.runtime.pending.length > 0) {
      await h.complete(0, true);
      continue;
    }
    const next = h.clock.nextWakeAt();
    if (next === undefined) return;
    await h.advance(Math.max(0, next - h.clock.now()));
  }
  throw new Error('did not quiesce');
}

describe('E04-01-AT04: invariants under arbitrary operation sequences (use-cases, in-memory ports)', () => {
  it(`hold for ${SEQUENCES} seeded sequences of ${STEPS} operations`, async () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= SEQUENCES; seed++) {
      const r = rng(seed);
      const h = harness(POLICY);
      const t: Track = { maxGeneration: new Map(), deletedAt: new Map(), delivered: [], keys: [] };
      const log: string[] = [];
      for (let i = 0; i < STEPS; i++) {
        log.push(await step(r, h, t));
        await checkStep(h, t, `seed ${seed} step ${i}: ${log.slice(-3).join(' | ')}`);
        for (const id of IDS) seen.add((await stateOf(h, id))?.status ?? 'absent');
      }
      await drain(h);
      await checkStep(h, t, `seed ${seed} after drain`);
      for (const id of IDS) {
        const s = await stateOf(h, id);
        const live = h.runtime.liveGenerations(id);
        const where = `seed ${seed} ${id} ${s?.status}/g${s?.generation} live=${JSON.stringify(live)}`;
        expect(live.length, `at most one live process: ${where}`).toBeLessThanOrEqual(1);
        if (!s) {
          expect(live, where).toEqual([]);
          continue;
        }
        expect(['provisioning', 'stopping', 'deleting'], `transient status left: ${where}`).not.toContain(s.status);
        if (s.status === 'running') expect(live, `running has its process: ${where}`).toEqual([s.generation]);
        if (s.status === 'new' || s.status === 'stopped' || s.status === 'deleted') expect(live, `no process: ${where}`).toEqual([]);
      }
    }
    // The generator reaches every status.
    for (const st of ['provisioning', 'running', 'stopping', 'stopped', 'error', 'deleting', 'deleted']) expect(seen, st).toContain(st);
  }, 120_000);
});
