import { describe, expect, it } from 'vitest';
import { canonicalJson, requestHash } from '../../src/index.ts';
import { cmd, harness, OWNER, WS } from './harness.ts';

const gen = async (h: ReturnType<typeof harness>) => (await h.repo.load(WS))?.state.generation;

describe('normal: new -> running -> stopped -> running through the use-cases', () => {
  it('runs effects through the ports and reports status', async () => {
    const h = harness();
    expect(await h.service.start(cmd('key-start-1'))).toEqual({ ok: true, value: { workspaceId: WS, status: 'provisioning', generation: 1, attempt: 1 } });
    expect(h.runtime.calls).toEqual([{ op: 'launch', id: WS, generation: 1 }]);
    await h.complete();
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toEqual({ ok: true, value: { workspaceId: WS, status: 'running', generation: 1 } });
    expect(h.runtime.liveGenerations(WS)).toEqual([1]);
    expect((await h.service.stop(cmd('key-stop-1'))).ok).toBe(true);
    await h.complete();
    expect(h.runtime.liveGenerations(WS)).toEqual([]);
    expect((await h.service.status({ owner: OWNER, workspaceId: WS })).ok && (await h.repo.load(WS))?.state.status).toBe('stopped');
    expect(await h.service.start(cmd('key-start-2'))).toMatchObject({ ok: true, value: { status: 'provisioning', generation: 3 } });
    await h.complete();
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toEqual({ ok: true, value: { workspaceId: WS, status: 'running', generation: 3 } });
  });

  it('delete stops the processes and releases the workspace', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    await h.complete();
    expect(await h.service.delete(cmd('key-delete-1'))).toMatchObject({ ok: true, value: { status: 'deleting', generation: 2 } });
    await h.complete();
    expect(h.runtime.liveGenerations(WS)).toEqual([]);
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toMatchObject({ ok: true, value: { status: 'deleted' } });
    expect(await h.service.start(cmd('key-start-2'))).toEqual({ ok: false, error: { type: 'deleted' } });
  });
});

describe('E04-01-AT01 (use-case): stale completion notice', () => {
  it('a generation=2 notice on running generation=3 is refused and nothing is stored', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    await h.complete();
    await h.service.stop(cmd('key-stop-1'));
    await h.complete();
    await h.service.start(cmd('key-start-2'));
    await h.complete();
    const before = await h.repo.load(WS);
    expect(before?.state).toMatchObject({ status: 'running', generation: 3 });
    const r = await h.service.notify({ workspaceId: WS, event: { kind: 'event', type: 'stop_succeeded', generation: 2 } });
    expect(r).toEqual({ ok: false, error: { type: 'stale_generation', current: 3, received: 2, compensation: [] } });
    expect(await h.repo.load(WS)).toBe(before); // same stored object: no commit happened
  });

  it('a launch that completes after stop is refused and its process is reaped', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1')); // launch(1) pending
    await h.service.stop(cmd('key-stop-1')); // terminate(2) pending
    await h.complete(1); // stop completes first: nothing to stop yet
    expect((await h.repo.load(WS))?.state).toMatchObject({ status: 'stopped', generation: 2 });
    await h.complete(0); // the launch finishes late and its process starts
    expect(h.runtime.calls.at(-1)).toEqual({ op: 'reap', id: WS, generation: 1 });
    expect(h.runtime.liveGenerations(WS)).toEqual([]);
    expect((await h.repo.load(WS))?.state).toMatchObject({ status: 'stopped', generation: 2 });
  });
});

describe('E04-01-AT02: same idempotency key and request hash', () => {
  it('start twice returns the same result and advances the generation once', async () => {
    const h = harness();
    const first = await h.service.start(cmd('key-start-1'));
    const second = await h.service.start(cmd('key-start-1'));
    expect(second).toEqual(first);
    expect(await gen(h)).toBe(1);
    expect(h.runtime.calls.filter((c) => c.op === 'launch')).toHaveLength(1);
  });

  it('replays the stored result even after the state moved on (no second launch from stopped)', async () => {
    const h = harness();
    const first = await h.service.start(cmd('key-start-1'));
    await h.complete();
    await h.service.stop(cmd('key-stop-1'));
    await h.complete();
    expect(await gen(h)).toBe(2);
    expect(await h.service.start(cmd('key-start-1'))).toEqual(first);
    expect(await gen(h)).toBe(2);
    expect((await h.repo.load(WS))?.state.status).toBe('stopped');
  });

  it('the same key runs again after its record expired', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    await h.complete();
    await h.service.stop(cmd('key-stop-1'));
    await h.complete();
    await h.advance(24 * 60 * 60 * 1000);
    expect(await h.service.start(cmd('key-start-1'))).toMatchObject({ ok: true, value: { status: 'provisioning', generation: 3 } });
  });
});

describe('E04-01-AT03: same key, different request hash', () => {
  it('is a 409-equivalent conflict and changes nothing', async () => {
    const h = harness();
    await h.service.start(cmd('key-shared-1', 'app-a'));
    const commits = h.repo.commits;
    const r = await h.service.start(cmd('key-shared-1', 'app-b')); // same owner/operation/key, other parameters
    expect(r).toEqual({ ok: false, error: { type: 'conflict', reason: 'idempotency_conflict' } });
    expect(h.repo.commits).toBe(commits);
    expect(await h.repo.load('app-b' as typeof WS)).toBeUndefined();
    expect(h.runtime.calls).toHaveLength(1);
  });

  it('the request hash is canonical (key order does not matter) and differs by parameters', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }] })).toBe('{"a":[{"c":null,"d":2}],"b":1}');
    expect(requestHash({ workspaceId: 'a', x: 1 })).toBe(requestHash({ x: 1, workspaceId: 'a' }));
    expect(requestHash({ workspaceId: 'a' })).not.toBe(requestHash({ workspaceId: 'b' }));
    expect(requestHash({ workspaceId: 'a' })).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('the same key may be used for another operation (separate scope)', async () => {
    const h = harness();
    await h.service.start(cmd('key-shared-1'));
    await h.complete();
    expect((await h.service.stop(cmd('key-shared-1'))).ok).toBe(true);
  });
});

describe('edge: stop/delete win over start', () => {
  it('start while stopping is a conflict and is not recorded under its key', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    await h.complete();
    await h.service.stop(cmd('key-stop-1'));
    expect(await h.service.start(cmd('key-start-2'))).toEqual({ ok: false, error: { type: 'conflict', reason: 'stop_in_progress' } });
    await h.complete();
    // The refused key is free: retrying it after the stop succeeds.
    expect(await h.service.start(cmd('key-start-2'))).toMatchObject({ ok: true, value: { status: 'provisioning', generation: 3 } });
  });

  it('delete while provisioning supersedes the launch', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    expect(await h.service.delete(cmd('key-delete-1'))).toMatchObject({ ok: true, value: { status: 'deleting', generation: 2 } });
    expect(await h.service.start(cmd('key-start-2'))).toEqual({ ok: false, error: { type: 'conflict', reason: 'delete_in_progress' } });
    await h.complete(1); // remove
    await h.complete(0); // late launch -> reaped
    expect((await h.repo.load(WS))?.state.status).toBe('deleted');
    expect(h.runtime.liveGenerations(WS)).toEqual([]);
  });
});

describe('failure: launch failures back off exponentially, then error', () => {
  it('retries via the clock and stops at maxAttempts', async () => {
    const h = harness({ maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 150 });
    await h.service.start(cmd('key-start-1'));
    await h.complete(0, false);
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toEqual({
      ok: true,
      value: { workspaceId: WS, status: 'provisioning', generation: 1, attempt: 1, retryAt: 1_100 },
    });
    await h.advance(99);
    expect(h.runtime.pending).toHaveLength(0);
    await h.advance(1);
    expect(h.runtime.pending).toMatchObject([{ op: 'launch', generation: 2 }]);
    await h.complete(0, false);
    expect((await h.repo.load(WS))?.state).toMatchObject({ phase: { kind: 'backoff', retryAt: 1_250 } }); // capped at 150
    await h.advance(150);
    await h.complete(0, false);
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toEqual({
      ok: true,
      value: { workspaceId: WS, status: 'error', generation: 3, reason: { code: 'launch_failed', attempts: 3 } },
    });
  });

  it('a submission the runtime rejects is recorded as that operation failing', async () => {
    const h = harness({ maxAttempts: 1, baseDelayMs: 100, maxDelayMs: 100 });
    h.runtime.rejectNext = true;
    expect(await h.service.start(cmd('key-start-1'))).toMatchObject({ ok: true, value: { status: 'provisioning' } });
    expect((await h.repo.load(WS))?.state).toMatchObject({ status: 'error', reason: { code: 'launch_failed', attempts: 1 } });
  });
});

describe('security: validation, owner isolation and no echo of secrets', () => {
  // Built at run time so that the tracked file does not contain the marker that check:secrets looks for.
  const CANARY = ['KATA', 'CANARY', 'e0401x'].join('_');

  it('invalid input is refused with paths and codes only (the value is never echoed)', async () => {
    const h = harness();
    for (const bad of [
      { owner: OWNER, workspaceId: CANARY.toUpperCase(), idempotencyKey: 'key-start-1' },
      { owner: OWNER, workspaceId: WS, idempotencyKey: `${CANARY} with spaces` },
      { owner: OWNER, workspaceId: WS, idempotencyKey: 'key-start-1', extra: CANARY },
      { owner: `${CANARY}!`, workspaceId: WS, idempotencyKey: 'key-start-1' },
      null,
      CANARY,
    ]) {
      const r = await h.service.start(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.type).toBe('invalid_input');
      expect(JSON.stringify(r)).not.toContain(CANARY);
    }
    expect(h.repo.commits).toBe(0);
    expect(h.runtime.calls).toEqual([]);
    const n = await h.service.notify({ workspaceId: WS, event: { kind: 'event', type: 'launch_succeeded', generation: -1, note: CANARY } });
    expect(n.ok).toBe(false);
    expect(JSON.stringify(n)).not.toContain(CANARY);
  });

  it('another owner sees not_found and cannot stop, delete or replay', async () => {
    const h = harness();
    await h.service.start(cmd('key-start-1'));
    for (const r of [
      await h.service.status({ owner: 'someone-else', workspaceId: WS }),
      await h.service.stop(cmd('key-stop-1', WS, 'someone-else')),
      await h.service.delete(cmd('key-delete-1', WS, 'someone-else')),
      await h.service.start(cmd('key-start-1', WS, 'someone-else')),
    ]) {
      expect(r).toEqual({ ok: false, error: { type: 'not_found' } });
    }
    expect(await gen(h)).toBe(1);
  });

  it('stop or delete of an unknown workspace is not_found; failure reasons carry no runtime text', async () => {
    const h = harness();
    expect(await h.service.stop(cmd('key-stop-1'))).toEqual({ ok: false, error: { type: 'not_found' } });
    expect(await h.service.delete(cmd('key-delete-1'))).toEqual({ ok: false, error: { type: 'not_found' } });
    await h.service.start(cmd('key-start-1'));
    await h.complete();
    const c = h.runtime.crash(WS, 1, 1);
    await h.service.notify({ workspaceId: c.id, event: c.event });
    expect(await h.service.status({ owner: OWNER, workspaceId: WS })).toEqual({
      ok: true,
      value: { workspaceId: WS, status: 'error', generation: 1, reason: { code: 'exited', exitCode: 1 } },
    });
  });
});
