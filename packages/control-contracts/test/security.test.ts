// Test plan (security): canary secrets and personal data do not appear in the package's files or in responses; inputs
// are never echoed back in errors; side effects and secrets never travel in a GET (URL).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROCEDURES, PROCEDURE_NAMES, buildRequest } from '../src/index.ts';
import { PROJECT_ID, createHandlers } from '../mocks/index.ts';

const ORIGIN = 'http://127.0.0.1:4310';
// Built at run time so the marker never appears in a tracked file (scripts/ci/check-secrets.ts looks for it).
const CANARY_PREFIX = ['KATA', 'CANARY', ''].join('_');
const CANARY = `${CANARY_PREFIX}E0404${Math.random().toString(36).slice(2, 10)}`;

const server = setupServer(...createHandlers({ origin: ORIGIN, scenario: 'ready' }));
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'dist') return [];
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

describe('security', () => {
  it('no e-mail addresses or canary markers in the package sources, mocks, fixtures and golden', () => {
    const root = new URL('..', import.meta.url).pathname;
    const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
    for (const f of filesUnder(root)) {
      if (f.endsWith('LICENSE')) continue;
      const text = readFileSync(f, 'utf8');
      expect(email.test(text), f).toBe(false);
      expect(text.includes(CANARY_PREFIX), f).toBe(false);
    }
  });

  it('never echoes input values in error responses (a secret pasted into a field is not reflected)', async () => {
    const cases: [string, unknown][] = [
      ['project.get', { projectId: CANARY }],
      ['project.rename', { projectId: PROJECT_ID, name: `x\u0000${CANARY}`, idempotencyKey: CANARY.slice(0, 7) }],
      ['graph.get', { projectId: PROJECT_ID, view: CANARY }],
      ['dbApproval.issue', { projectId: PROJECT_ID, generation: 1, planDigest: CANARY, idempotencyKey: 'key-canary-02' }],
      ['project.create', { idempotencyKey: 'key-canary-01', [CANARY]: CANARY }],
    ];
    for (const [name, input] of cases) {
      const res = await fetch(buildRequest(ORIGIN, name as (typeof PROCEDURE_NAMES)[number], input, 'test-session'));
      const text = await res.text();
      expect(res.status, name).toBe(400);
      expect(text.includes(CANARY), name).toBe(false);
      expect(text.includes(CANARY_PREFIX), name).toBe(false);
    }
  });

  it('every procedure with an idempotency key or a token is a mutation (POST), never a query (GET URL)', () => {
    for (const name of PROCEDURE_NAMES) {
      const shape = (PROCEDURES[name].input as unknown as { shape: Record<string, unknown> }).shape;
      if ('idempotencyKey' in shape || 'token' in shape) expect(PROCEDURES[name].type, name).toBe('mutation');
    }
  });

  it('builds requests without cookies and with the session in the Authorization header only', () => {
    const r = buildRequest(ORIGIN, 'project.get', { projectId: PROJECT_ID }, 'test-session');
    expect(r.headers.get('authorization')).toBe('Bearer test-session');
    expect(r.headers.get('cookie')).toBeNull();
    expect(r.url).not.toContain('test-session');
    const m = buildRequest(ORIGIN, 'dbApproval.issue', { idempotencyKey: 'key-secret-0001' }, 'test-session');
    expect(m.method).toBe('POST');
    expect(m.url).not.toContain('key-secret-0001');
  });
});
