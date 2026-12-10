// E04-04-AT02: the MSW handlers answer every scenario with contract-conforming responses. Calls go through real
// fetch, intercepted by msw/node, and every response is checked with the shared checkResponse.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildRequest, checkResponse, type Conformance, type ProcedureName } from '../src/index.ts';
import {
  MockBackend,
  PROJECT_ID,
  REVISION_CURRENT,
  SCENARIO_NAMES,
  createHandlers,
  type ScenarioName,
} from '../mocks/index.ts';

const ORIGIN = 'http://127.0.0.1:4310';
const SESSION = 'test-session';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function use(scenario: ScenarioName, extra: { now?: () => number } = {}): MockBackend {
  const backend = new MockBackend({ scenario, ...extra });
  server.use(...createHandlers({ origin: ORIGIN, backend }));
  return backend;
}

async function call<N extends ProcedureName>(name: N, input: unknown, session: string | null = SESSION): Promise<{ status: number; c: Conformance<N> }> {
  const res = await fetch(buildRequest(ORIGIN, name, input, session));
  const body: unknown = await res.json();
  const c = checkResponse(name, res.status, body);
  if (!c.ok) throw new Error(`${name} (${res.status}) does not conform: ${c.problems.join('; ')}`);
  return { status: res.status, c };
}

async function data<N extends ProcedureName>(name: N, input: unknown) {
  const { c } = await call(name, input);
  if (!c.ok || c.kind !== 'success') throw new Error(`${name} did not succeed: ${JSON.stringify(c)}`);
  return c.data;
}

const key = (s: string): string => `key-${s}-0001`;
const P = { projectId: PROJECT_ID };

// One call per procedure, valid input; the mutations run against a fresh backend per scenario.
const CALLS: [ProcedureName, unknown][] = [
  ['project.list', {}],
  ['project.get', P],
  ['workspace.status', P],
  ['graph.get', { ...P, view: 'architecture' }],
  ['checks.list', P],
  ['checks.run', { ...P, idempotencyKey: key('run') }],
  ['workspace.start', { ...P, idempotencyKey: key('start') }],
  ['workspace.stop', { ...P, generation: 1, idempotencyKey: key('stop') }],
  ['dbApproval.issue', { ...P, generation: 1, planDigest: `sha256:${'d'.repeat(64)}`, idempotencyKey: key('appr') }],
  ['project.rename', { ...P, name: 'Renamed', idempotencyKey: key('rename') }],
  ['project.create', { name: 'New one', idempotencyKey: key('create') }],
  ['project.delete', { ...P, idempotencyKey: key('delete') }],
];

describe('every procedure conforms in every scenario', () => {
  it.each(SCENARIO_NAMES)('%s', async (scenario) => {
    use(scenario);
    for (const [name, input] of CALLS) await call(name, input); // throws on a non-conforming response
  });
});

describe('scenario states (UX-05)', () => {
  it('empty: an empty list and NOT_FOUND for a project', async () => {
    use('empty');
    expect(await data('project.list', {})).toEqual({ items: [], nextCursor: null });
    const { status, c } = await call('project.get', P);
    expect(status).toBe(404);
    expect(c.ok && c.kind === 'error' && c.error.data.retryable).toBe(false);
  });

  it('starting / retrying: provisioning, not ready, nothing analysed', async () => {
    use('starting');
    expect(await data('workspace.status', P)).toEqual({ workspace: { workspaceId: PROJECT_ID, status: 'provisioning', generation: 1, attempt: 1 }, readiness: 'not_ready' });
    expect(await data('graph.get', { ...P, view: 'architecture' })).toEqual({ state: 'not_analyzed' });
    use('retrying');
    expect(await data('workspace.status', P)).toMatchObject({ workspace: { status: 'provisioning', attempt: 2, retryAt: expect.any(Number) as number } });
  });

  it('initializing / initFailed: initialization state is reported', async () => {
    use('initializing');
    expect((await data('project.get', P)).initialization).toEqual({ state: 'running' });
    use('initFailed');
    expect((await data('project.get', P)).initialization).toEqual({ state: 'failed', failure: 'dependency_install_failed' });
  });

  it('failure: the workspace error reason, a failed analysis and failed checks', async () => {
    use('failure');
    expect((await data('workspace.status', P)).workspace).toMatchObject({ status: 'error', reason: { code: 'launch_failed', attempts: 5 } });
    expect(await data('graph.get', { ...P, view: 'architecture' })).toMatchObject({ state: 'available', envelope: { status: 'failed' } });
    expect((await data('checks.list', P)).results.map((r) => r.status)).toContain('failed');
  });

  it('unanalyzed / analyzing', async () => {
    use('unanalyzed');
    expect(await data('graph.get', { ...P, view: 'data' })).toEqual({ state: 'not_analyzed' });
    expect((await data('checks.list', P)).results.every((r) => r.status === 'not_run')).toBe(true);
    use('analyzing');
    expect(await data('graph.get', { ...P, view: 'domain' })).toMatchObject({ state: 'analyzing' });
  });

  it('stale: the last good graph is marked stale and refreshing, checks are stale', async () => {
    use('stale');
    expect(await data('graph.get', { ...P, view: 'architecture' })).toMatchObject({ state: 'available', refreshing: true, envelope: { stale: true, status: 'partial' } });
    const list = await data('checks.list', P);
    expect(list.currentRevision).toBe(REVISION_CURRENT);
    expect(list.results.every((r) => r.stale && r.revision !== REVISION_CURRENT)).toBe(true);
  });

  it('unavailable: 503, retryable', async () => {
    use('unavailable');
    const { status, c } = await call('project.list', {});
    expect(status).toBe(503);
    expect(c.ok && c.kind === 'error' && c.error.data.retryable).toBe(true);
  });

  it('unauthorized, and a call without a session: 401, not retryable', async () => {
    use('unauthorized');
    expect((await call('project.list', {})).status).toBe(401);
    use('ready');
    const { status, c } = await call('project.list', {}, null);
    expect(status).toBe(401);
    expect(c.ok && c.kind === 'error' && c.error.data).toMatchObject({ reason: 'session_missing', retryable: false });
  });
});

describe('behaviour of the mock backend', () => {
  it('create -> list -> rename -> delete', async () => {
    use('empty');
    const created = await data('project.create', { name: 'Recipes', idempotencyKey: key('c1') });
    expect(created.initialization).toEqual({ state: 'pending' });
    expect((await data('project.list', {})).items.map((p) => p.name)).toEqual(['Recipes']);
    expect((await data('project.rename', { projectId: created.projectId, name: 'Recipe box', idempotencyKey: key('r1') })).name).toBe('Recipe box');
    expect(await data('project.delete', { projectId: created.projectId, idempotencyKey: key('d1') })).toEqual({ projectId: created.projectId, deletion: 'deleted' });
    expect((await call('project.get', { projectId: created.projectId })).status).toBe(404);
  });

  it('paginates the project list', async () => {
    use('ready');
    const first = await data('project.list', { limit: 1 });
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await data('project.list', { limit: 1, cursor: first.nextCursor });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(second.items[0]!.projectId).not.toBe(first.items[0]!.projectId);
  });

  it('replays an idempotent mutation and refuses the key with another request', async () => {
    use('empty');
    const a = await data('project.create', { name: 'A', idempotencyKey: key('same') });
    const b = await data('project.create', { name: 'A', idempotencyKey: key('same') });
    expect(b).toEqual(a);
    expect((await data('project.list', {})).items).toHaveLength(1);
    const { status, c } = await call('project.create', { name: 'B', idempotencyKey: key('same') });
    expect(status).toBe(409);
    expect(c.ok && c.kind === 'error' && c.error.data.reason).toBe('idempotency_key_reused');
  });

  it('workspace stop with an old generation is a CONFLICT (stale_generation); start while stopping is refused', async () => {
    use('ready');
    const stopping = await data('workspace.stop', { ...P, generation: 1, idempotencyKey: key('s1') });
    expect(stopping).toMatchObject({ status: 'stopping', generation: 2 });
    const stale = await call('workspace.stop', { ...P, generation: 1, idempotencyKey: key('s2') });
    expect(stale.status).toBe(409);
    expect(stale.c.ok && stale.c.kind === 'error' && stale.c.error.data.reason).toBe('stale_generation');
    const start = await call('workspace.start', { ...P, idempotencyKey: key('s3') });
    expect(start.c.ok && start.c.kind === 'error' && start.c.error.data.reason).toBe('stop_in_progress');
  });

  it('approval token: issue -> consume once; reuse and a mismatched binding are refused', async () => {
    const backend = use('ready');
    const planDigest = `sha256:${'d'.repeat(64)}`;
    const issued = await data('dbApproval.issue', { ...P, generation: 1, planDigest, idempotencyKey: key('a1') });
    expect(issued.binding).toEqual({ projectId: PROJECT_ID, generation: 1, planDigest });
    expect(backend.consumeApproval({ ...P, generation: 1, planDigest, token: issued.token })).toMatchObject({ ok: true, record: { approvalId: issued.approvalId } });
    expect(backend.consumeApproval({ ...P, generation: 1, planDigest, token: issued.token })).toMatchObject({ ok: false, reason: 'approval_used' });

    const other = await data('dbApproval.issue', { ...P, generation: 1, planDigest, idempotencyKey: key('a2') });
    expect(backend.consumeApproval({ ...P, generation: 2, planDigest, token: other.token })).toMatchObject({ ok: false, reason: 'approval_mismatch' });

    const wrongGen = await call('dbApproval.issue', { ...P, generation: 7, planDigest, idempotencyKey: key('a3') });
    expect(wrongGen.c.ok && wrongGen.c.kind === 'error' && wrongGen.c.error.data.reason).toBe('stale_generation');
  });

  it('approval token is refused once the generation moved on (stop) and after the project is deleted', async () => {
    const backend = use('ready');
    const planDigest = `sha256:${'d'.repeat(64)}`;
    const issued = await data('dbApproval.issue', { ...P, generation: 1, planDigest, idempotencyKey: key('g1') });
    expect(await data('workspace.stop', { ...P, generation: 1, idempotencyKey: key('g2') })).toMatchObject({ generation: 2 });
    expect(backend.consumeApproval({ ...P, generation: 1, planDigest, token: issued.token })).toMatchObject({ ok: false, reason: 'stale_generation' });
    // the failed attempt burned the token: it cannot be retried with another binding
    expect(backend.consumeApproval({ ...P, generation: 2, planDigest, token: issued.token })).toMatchObject({ ok: false, reason: 'approval_used' });

    const fresh = await data('dbApproval.issue', { ...P, generation: 2, planDigest, idempotencyKey: key('g3') });
    await data('project.delete', { ...P, idempotencyKey: key('g4') });
    expect(backend.consumeApproval({ ...P, generation: 2, planDigest, token: fresh.token })).toMatchObject({ ok: false, reason: 'project_not_found' });
  });

  it('approval consume is not reachable over HTTP', async () => {
    use('ready');
    const res = await fetch(`${ORIGIN}/api/trpc/dbApproval.consume`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SESSION}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...P, generation: 1, planDigest: `sha256:${'d'.repeat(64)}`, token: 'A'.repeat(43) }),
    });
    expect(res.status).toBe(404);
  });

  it('approval token expires', async () => {
    let now = 1_000;
    const backend = use('ready', { now: () => now });
    const planDigest = `sha256:${'d'.repeat(64)}`;
    const issued = await data('dbApproval.issue', { ...P, generation: 1, planDigest, idempotencyKey: key('e1') });
    now = issued.expiresAt;
    expect(backend.consumeApproval({ ...P, generation: 1, planDigest, token: issued.token })).toMatchObject({ ok: false, reason: 'approval_expired' });
  });

  it('refuses the wrong method, bad JSON, invalid input and oversized bodies with conforming errors', async () => {
    use('ready');
    const wrong = await fetch(new Request(`${ORIGIN}/api/trpc/project.create`, { method: 'GET', headers: { authorization: `Bearer ${SESSION}` } }));
    expect(wrong.status).toBe(405);
    expect(checkResponse('project.create', 405, await wrong.json()).ok).toBe(true);

    const badJson = await fetch(new Request(`${ORIGIN}/api/trpc/project.create`, { method: 'POST', headers: { authorization: `Bearer ${SESSION}` }, body: '{' }));
    expect(badJson.status).toBe(400);
    expect(checkResponse('project.create', 400, await badJson.json()).ok).toBe(true);

    const invalid = await call('graph.get', { ...P, view: 'everything' });
    expect(invalid.status).toBe(400);
    expect(invalid.c.ok && invalid.c.kind === 'error' && invalid.c.error.data.issues).toEqual([{ path: 'view', code: 'invalid_value' }]);

    const big = await call('project.create', { idea: 'x'.repeat(70_000), idempotencyKey: key('big') });
    expect(big.status).toBe(413);
  });
});
