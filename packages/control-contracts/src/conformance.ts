// The shared contract check: given a procedure and an HTTP response (status and parsed JSON body), says whether the
// response conforms to the contract. The MSW mocks are tested with it here; the real server (E04-03, E17-02, E21-04)
// runs the same function in its own tests, so both sides are held to one definition.
import { validateEnvelope } from '@katastudio/graph-contract';
import type { ApiError } from './errors.ts';
import { toInputIssues, type InputIssue } from './errors.ts';
import { PROCEDURES, allowedReasons, type ProcedureName, type ProcedureOutput } from './procedures.ts';
import { ErrorEnvelopeSchema, successEnvelopeSchema } from './wire.ts';

export type Conformance<N extends ProcedureName = ProcedureName> =
  | { readonly ok: true; readonly kind: 'success'; readonly data: ProcedureOutput<N> }
  | { readonly ok: true; readonly kind: 'error'; readonly error: ApiError }
  | { readonly ok: false; readonly problems: readonly string[] };

const describe = (issues: readonly InputIssue[]): string[] => issues.map((i) => `${i.path || '(root)'}: ${i.code}`);

export function checkResponse<N extends ProcedureName>(name: N, httpStatus: number, body: unknown): Conformance<N> {
  const proc = PROCEDURES[name];
  if (httpStatus === 200) {
    const r = successEnvelopeSchema(proc.output).safeParse(body);
    if (!r.success) return { ok: false, problems: describe(toInputIssues(r.error)) };
    const data = r.data.result.data as ProcedureOutput<N>;
    // graph.get: the envelope must also pass the graph contract's cross-element rules (E13-01).
    if (name === 'graph.get') {
      const g = data as ProcedureOutput<'graph.get'>;
      if (g.state === 'available') {
        const v = validateEnvelope(g.envelope);
        if (!v.ok) return { ok: false, problems: v.issues.map((i) => `envelope ${i.path.join('.')}: ${i.code}`) };
      }
    }
    return { ok: true, kind: 'success', data };
  }
  const r = ErrorEnvelopeSchema.safeParse(body);
  if (!r.success) return { ok: false, problems: [`HTTP ${httpStatus} without a conforming error body`, ...describe(toInputIssues(r.error))] };
  const e = r.data.error;
  const problems: string[] = [];
  if (e.data.httpStatus !== httpStatus) problems.push(`HTTP status ${httpStatus} differs from error.data.httpStatus ${e.data.httpStatus}`);
  if (e.data.path !== name) problems.push(`error.data.path ${String(e.data.path)} is not ${name}`);
  const allowed = allowedReasons(name, e.data.code);
  if (allowed !== 'any' && !allowed.includes(e.data.reason)) problems.push(`${name} does not declare ${e.data.code}/${e.data.reason}`);
  return problems.length ? { ok: false, problems } : { ok: true, kind: 'error', error: e };
}
