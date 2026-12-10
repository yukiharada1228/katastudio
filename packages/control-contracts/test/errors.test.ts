// Test plan (edge): the retryable value of every error code, and the error body rules.
import { describe, expect, it } from 'vitest';
import { ApiErrorSchema, ERROR_CODES, ERROR_SCHEMAS, ERROR_TABLE, PROCEDURE_NAMES, checkResponse, makeApiError } from '../src/index.ts';

const EXPECTED = {
  BAD_REQUEST: [400, false],
  UNAUTHORIZED: [401, false],
  FORBIDDEN: [403, false],
  NOT_FOUND: [404, false],
  METHOD_NOT_SUPPORTED: [405, false],
  CONFLICT: [409, false],
  PAYLOAD_TOO_LARGE: [413, false],
  TOO_MANY_REQUESTS: [429, true],
  INTERNAL_SERVER_ERROR: [500, false],
  SERVICE_UNAVAILABLE: [503, true],
} as const;

const opts = { requestId: 'req_test_0001', path: 'project.get' };

describe('error codes', () => {
  it('covers design §9 statuses (400/401/403/404/409/413/429/503) with the fixed retryable value', () => {
    expect(new Set(ERROR_CODES)).toEqual(new Set(Object.keys(EXPECTED)));
    for (const [code, [status, retryable]] of Object.entries(EXPECTED)) {
      const t = ERROR_TABLE[code as keyof typeof EXPECTED];
      expect([t.httpStatus, t.retryable], code).toEqual([status, retryable]);
    }
  });

  it('accepts a body with the table values and rejects a flipped retryable for every code', () => {
    for (const code of ERROR_CODES) {
      const e = makeApiError(code, ERROR_TABLE[code].reasons[0], opts);
      expect(ERROR_SCHEMAS[code].safeParse(e).success, code).toBe(true);
      expect(e.data.retryable).toBe(EXPECTED[code][1]);
      const flipped = { ...e, data: { ...e.data, retryable: !e.data.retryable } };
      expect(ApiErrorSchema.safeParse(flipped).success, code).toBe(false);
      const wrongStatus = { ...e, data: { ...e.data, httpStatus: 418 } };
      expect(ApiErrorSchema.safeParse(wrongStatus).success, code).toBe(false);
    }
  });

  it('only retryable codes may carry retryAfterMs; only BAD_REQUEST carries issues', () => {
    const conflict = makeApiError('CONFLICT', 'stale_generation', opts);
    expect(ApiErrorSchema.safeParse({ ...conflict, data: { ...conflict.data, retryAfterMs: 10 } }).success).toBe(false);
    const busy = makeApiError('SERVICE_UNAVAILABLE', 'unavailable', { ...opts, retryAfterMs: 500 });
    expect(ApiErrorSchema.safeParse(busy).success).toBe(true);
    const bad = makeApiError('BAD_REQUEST', 'invalid_input', { ...opts, issues: [{ path: 'projectId', code: 'invalid_format' }] });
    expect(ApiErrorSchema.safeParse(bad).success).toBe(true);
    expect(ApiErrorSchema.safeParse({ ...conflict, data: { ...conflict.data, issues: [] } }).success).toBe(false);
  });

  it('rejects a message other than the fixed one (no stack traces or secrets in error bodies)', () => {
    const e = makeApiError('INTERNAL_SERVER_ERROR', 'internal', opts);
    const leaked = { ...e, message: 'TypeError: x is undefined\n    at handler (/home/user/studio/server.js:10:5)' };
    expect(ApiErrorSchema.safeParse(leaked).success).toBe(false);
    expect(ApiErrorSchema.safeParse({ ...e, data: { ...e.data, stack: 'at x' } }).success).toBe(false);
  });

  it('rejects a reason of another code and refuses to build one', () => {
    const e = makeApiError('NOT_FOUND', 'not_found', opts);
    expect(ApiErrorSchema.safeParse({ ...e, data: { ...e.data, reason: 'stale_generation' } }).success).toBe(false);
    expect(() => makeApiError('NOT_FOUND', 'stale_generation' as never, opts)).toThrow();
  });

  it('checkResponse refuses a reason the procedure does not declare and a status mismatch', () => {
    const e = makeApiError('CONFLICT', 'stale_generation', opts);
    expect(checkResponse('project.get', 409, { error: e }).ok).toBe(false);
    const nf = makeApiError('NOT_FOUND', 'not_found', opts);
    expect(checkResponse('project.get', 404, { error: nf }).ok).toBe(true);
    expect(checkResponse('project.get', 400, { error: nf }).ok).toBe(false);
    expect(checkResponse('project.list', 404, { error: nf }).ok).toBe(false); // wrong path and undeclared
  });

  it('every procedure may return the common errors', () => {
    for (const name of PROCEDURE_NAMES) {
      const e = makeApiError('SERVICE_UNAVAILABLE', 'unavailable', { requestId: 'req_test_0002', path: name });
      expect(checkResponse(name, 503, { error: e }).ok, name).toBe(true);
    }
  });
});
