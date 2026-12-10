// HTTP wire format of the management API, served by the Studio local server on 127.0.0.1 (ADR-050, ADR-036/ADR-003
// as decided in docs/spikes/E40-03.md).
//
// Format: tRPC's non-batched HTTP shape without a transformer (https://trpc.io/docs/rpc, retrieved 2026-12-10):
// - query:    GET  <base>/api/trpc/<procedure>?input=<encodeURIComponent(JSON.stringify(input))>
// - mutation: POST <base>/api/trpc/<procedure> with the JSON input as the body
// - success:  HTTP 200, { "result": { "data": <output> } }
// - error:    HTTP <data.httpStatus>, { "error": { "message", "code", "data": { ... } } } (errors.ts)
// That E04-03's tRPC server emits exactly this shape is to be confirmed there with checkResponse (conformance.ts).
//
// Session (E40-03): the session obtained from the launch token is sent as `Authorization: Bearer <session>`. No
// cookies. The launch-token exchange itself (`X-Kata-Launch`) is E19-01's and not part of this contract. Host and
// Origin checks are done by the server before any procedure runs (FORBIDDEN origin_rejected / host_rejected).
import { z } from 'zod';
import { ApiErrorSchema } from './errors.ts';
import { PROCEDURES, type ProcedureName } from './procedures.ts';

export const API_BASE_PATH = '/api/trpc';
export const SESSION_HEADER = 'authorization';
export const SESSION_SCHEME = 'Bearer';

export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z.strictObject({ result: z.strictObject({ data }) });
}
export const ErrorEnvelopeSchema = z.strictObject({ error: ApiErrorSchema });
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

export function httpMethodOf(name: ProcedureName): 'GET' | 'POST' {
  return PROCEDURES[name].type === 'query' ? 'GET' : 'POST';
}

/** The URL path (and query string, for a query) of a call. */
export function procedurePath(name: ProcedureName, input?: unknown): string {
  const path = `${API_BASE_PATH}/${name}`;
  if (PROCEDURES[name].type === 'mutation' || input === undefined) return path;
  return `${path}?input=${encodeURIComponent(JSON.stringify(input))}`;
}

/** A ready-to-send fetch Request for a call (used by the mocks' tests and by UI code before E04-03 lands). */
export function buildRequest(baseUrl: string, name: ProcedureName, input: unknown, session: string | null): Request {
  const headers = new Headers({ accept: 'application/json' });
  if (session !== null) headers.set(SESSION_HEADER, `${SESSION_SCHEME} ${session}`);
  const url = new URL(procedurePath(name, input), baseUrl);
  if (httpMethodOf(name) === 'GET') return new Request(url, { method: 'GET', headers });
  headers.set('content-type', 'application/json');
  return new Request(url, { method: 'POST', headers, body: JSON.stringify(input ?? {}) });
}
