// An in-memory backend that answers the management API exactly as the contract says: inputs are validated with the
// contract's input schemas, outputs are built from the contract's types and every response goes through
// checkResponse before it is returned (a mock that drifted from the contract throws instead of lying to the UI).
// It is not the real server: no Host/Origin checks, any non-empty Bearer session is accepted.
import {
  ApprovalConsumeRequestSchema,
  DEFAULT_APPROVAL_TTL_MS,
  ERROR_TABLE,
  PROCEDURES,
  SESSION_SCHEME,
  checkResponse,
  decideApprovalConsume,
  httpMethodOf,
  isProcedureName,
  makeApiError,
  toInputIssues,
  type ApiError,
  type ApprovalConsumeRequest,
  type ApprovalDecision,
  type ApprovalRecord,
  type ErrorCode,
  type ErrorReason,
  type InputIssue,
  type ProcedureName,
  type ProcedureOutput,
  type WorkspaceViewContract,
} from '../src/index.ts';
import { API_BASE_PATH, SESSION_HEADER } from '../src/wire.ts';
import { MOCK_NOW, MOCK_TEMPLATE_VERSION, checks, project as projectFixture } from './fixtures.ts';
import { scenario as scenarioState, type MockProject, type ScenarioName } from './scenarios.ts';

/** Request bodies above this size are refused with PAYLOAD_TOO_LARGE. */
export const MOCK_MAX_BODY_BYTES = 64 * 1024;

export interface MockBackendOptions {
  readonly scenario?: ScenarioName;
  /** Clock; defaults to the fixed MOCK_NOW. */
  readonly now?: () => number;
  /** Source of approval tokens; defaults to crypto.getRandomValues. */
  readonly randomBytes?: (n: number) => Uint8Array;
}

type Failure = { code: ErrorCode; reason: string; issues?: InputIssue[] };
type Outcome = { ok: true; data: unknown } | { ok: false; failure: Failure };

const fail = <C extends ErrorCode>(code: C, reason: ErrorReason<C>, issues?: InputIssue[]): Outcome => ({
  ok: false,
  failure: issues ? { code, reason, issues } : { code, reason },
});
const done = (data: unknown): Outcome => ({ ok: true, data });

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class MockBackend {
  readonly #now: () => number;
  readonly #random: (n: number) => Uint8Array;
  readonly #outage: 'unavailable' | 'unauthorized' | null;
  readonly #projects = new Map<string, MockProject>();
  readonly #idempotency = new Map<string, { input: string; data: unknown }>();
  readonly #approvals = new Map<string, ApprovalRecord>();
  #seq = 0;

  constructor(opts: MockBackendOptions = {}) {
    const s = scenarioState(opts.scenario ?? 'ready');
    this.#outage = s.outage;
    for (const p of s.projects) this.#projects.set(p.project.projectId, structuredClone(p));
    this.#now = opts.now ?? (() => MOCK_NOW);
    this.#random = opts.randomBytes ?? ((n) => crypto.getRandomValues(new Uint8Array(n)));
  }

  #next(prefix: string): string {
    this.#seq += 1;
    return `${prefix}_mock_${String(this.#seq).padStart(6, '0')}`;
  }

  /**
   * The in-process consume port the Studio local server (E21-04) uses before it applies a DB change. Not reachable
   * over HTTP (there is no dbApproval.consume procedure); exposed here so tests can exercise issue -> consume with the
   * same rules as the server. The project's current generation is looked up, so a token issued before a stop/start or
   * a delete is refused.
   */
  consumeApproval(request: ApprovalConsumeRequest): ApprovalDecision {
    const req = ApprovalConsumeRequestSchema.parse(request);
    const p = this.#projects.get(req.projectId);
    const d = decideApprovalConsume(
      this.#approvals.get(req.token),
      { projectId: req.projectId, generation: req.generation, planDigest: req.planDigest },
      p ? { generation: p.workspace.generation } : undefined,
      this.#now(),
    );
    if (d.record) this.#approvals.set(req.token, d.record);
    return d;
  }

  /** Answers one HTTP request to `<any origin>/api/trpc/<procedure>`. */
  async handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const name = url.pathname.startsWith(`${API_BASE_PATH}/`) ? url.pathname.slice(API_BASE_PATH.length + 1) : '';
    if (!isProcedureName(name)) return this.#errorResponse(null, { code: 'NOT_FOUND', reason: 'not_found' });

    const outcome = await this.#run(name, request, url);
    if (outcome.ok) {
      const body = { result: { data: outcome.data } };
      const c = checkResponse(name, 200, body);
      if (!c.ok) throw new Error(`mock response for ${name} violates the contract: ${c.problems.join('; ')}`);
      return Response.json(body, { status: 200 });
    }
    return this.#errorResponse(name, outcome.failure);
  }

  #errorResponse(name: ProcedureName | null, f: Failure): Response {
    const error: ApiError = makeApiError(f.code, f.reason as ErrorReason<typeof f.code>, {
      requestId: this.#next('req'),
      path: name,
      ...(f.issues ? { issues: f.issues } : {}),
      ...(ERROR_TABLE[f.code].retryable ? { retryAfterMs: 1000 } : {}),
    });
    const body = { error };
    if (name !== null) {
      const c = checkResponse(name, error.data.httpStatus, body);
      if (!c.ok) throw new Error(`mock error for ${name} violates the contract: ${c.problems.join('; ')}`);
    }
    return Response.json(body, { status: error.data.httpStatus });
  }

  async #run(name: ProcedureName, request: Request, url: URL): Promise<Outcome> {
    if (this.#outage === 'unavailable') return fail('SERVICE_UNAVAILABLE', 'unavailable');
    const auth = request.headers.get(SESSION_HEADER);
    if (auth === null || !auth.startsWith(`${SESSION_SCHEME} `) || auth.length <= SESSION_SCHEME.length + 1)
      return fail('UNAUTHORIZED', 'session_missing');
    if (this.#outage === 'unauthorized') return fail('UNAUTHORIZED', 'session_invalid');
    if (request.method !== httpMethodOf(name)) return fail('METHOD_NOT_SUPPORTED', 'method_not_supported');

    let raw: unknown;
    try {
      if (request.method === 'GET') {
        const q = url.searchParams.get('input');
        raw = q === null ? {} : JSON.parse(q);
      } else {
        const text = await request.text();
        if (new TextEncoder().encode(text).length > MOCK_MAX_BODY_BYTES) return fail('PAYLOAD_TOO_LARGE', 'payload_too_large');
        raw = text === '' ? {} : JSON.parse(text);
      }
    } catch {
      return fail('BAD_REQUEST', 'invalid_input', [{ path: '', code: 'invalid_json' }]);
    }
    const parsed = PROCEDURES[name].input.safeParse(raw);
    if (!parsed.success) return fail('BAD_REQUEST', 'invalid_input', toInputIssues(parsed.error));
    const input = parsed.data as Record<string, unknown>;

    const key = typeof input['idempotencyKey'] === 'string' ? `${name}\u0000${input['idempotencyKey']}` : null;
    if (key !== null) {
      const seen = this.#idempotency.get(key);
      const fingerprint = JSON.stringify(input);
      if (seen) return seen.input === fingerprint ? done(seen.data) : fail('CONFLICT', 'idempotency_key_reused');
      const out = this.#dispatch(name, input);
      if (out.ok) this.#idempotency.set(key, { input: fingerprint, data: out.data });
      return out;
    }
    return this.#dispatch(name, input);
  }

  #find(input: Record<string, unknown>): MockProject | undefined {
    return this.#projects.get(input['projectId'] as string);
  }

  #dispatch(name: ProcedureName, input: Record<string, unknown>): Outcome {
    const now = this.#now();
    switch (name) {
      case 'project.list': {
        const all = [...this.#projects.values()].map((p) => p.project).sort((a, b) => b.createdAt - a.createdAt || (a.projectId < b.projectId ? -1 : 1));
        const start = typeof input['cursor'] === 'string' ? Number.parseInt(input['cursor'].replace(/^o/, ''), 10) || 0 : 0;
        const limit = (input['limit'] as number | undefined) ?? 50;
        const items = all.slice(start, start + limit);
        const next = start + limit < all.length ? `o${start + limit}` : null;
        return done({ items, nextCursor: next } satisfies ProcedureOutput<'project.list'>);
      }
      case 'project.get': {
        const p = this.#find(input);
        return p ? done(p.project) : fail('NOT_FOUND', 'not_found');
      }
      case 'project.create': {
        let n = this.#projects.size + 1;
        while (this.#projects.has(`project-${n}`)) n += 1;
        const projectId = `project-${n}`;
        const created = projectFixture({
          projectId,
          name: (input['name'] as string | undefined) ?? `Project ${n}`,
          templateVersion: MOCK_TEMPLATE_VERSION,
          initialization: { state: 'pending' },
          createdAt: now,
          updatedAt: now,
        });
        this.#projects.set(projectId, {
          project: created,
          workspace: { workspaceId: projectId, status: 'new', generation: 0 },
          readiness: 'unknown',
          graph: { state: 'not_analyzed' },
          checks: { currentRevision: null, results: checks('not_run') },
        });
        return done({ projectId, templateVersion: created.templateVersion, initialization: created.initialization } satisfies ProcedureOutput<'project.create'>);
      }
      case 'project.rename': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        p.project = { ...p.project, name: input['name'] as string, updatedAt: now };
        return done(p.project);
      }
      case 'project.delete': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        this.#projects.delete(p.project.projectId);
        return done({ projectId: p.project.projectId, deletion: 'deleted' } satisfies ProcedureOutput<'project.delete'>);
      }
      case 'workspace.status': {
        const p = this.#find(input);
        return p ? done({ workspace: p.workspace, readiness: p.readiness } satisfies ProcedureOutput<'workspace.status'>) : fail('NOT_FOUND', 'not_found');
      }
      case 'workspace.start': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        const w = p.workspace;
        if (w.status === 'stopping') return fail('CONFLICT', 'stop_in_progress');
        if (w.status === 'deleting') return fail('CONFLICT', 'delete_in_progress');
        if (w.status === 'deleted') return fail('NOT_FOUND', 'not_found');
        if (w.status === 'running' || w.status === 'provisioning') return done(w);
        p.workspace = { workspaceId: w.workspaceId, status: 'provisioning', generation: w.generation + 1, attempt: 1 };
        p.readiness = 'not_ready';
        return done(p.workspace);
      }
      case 'workspace.stop': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        const w: WorkspaceViewContract = p.workspace;
        if (w.status === 'deleted') return fail('NOT_FOUND', 'not_found');
        if (w.status === 'deleting') return fail('CONFLICT', 'delete_in_progress');
        if (input['generation'] !== w.generation) return fail('CONFLICT', 'stale_generation');
        if (w.status === 'new' || w.status === 'stopped' || w.status === 'stopping') return done(w);
        p.workspace = { workspaceId: w.workspaceId, status: 'stopping', generation: w.generation + 1 };
        p.readiness = 'not_ready';
        return done(p.workspace);
      }
      case 'graph.get': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        const rev = input['revision'];
        if (rev !== undefined && (p.graph.state !== 'available' || p.graph.envelope.revision !== rev)) return done({ state: 'not_analyzed' });
        return done(p.graph);
      }
      case 'checks.list': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        const rev = input['revision'];
        const results = rev === undefined ? p.checks.results : p.checks.results.filter((r) => r.revision === rev);
        return done({ currentRevision: p.checks.currentRevision, results } satisfies ProcedureOutput<'checks.list'>);
      }
      case 'checks.run': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        if (p.checks.currentRevision !== null) p.checks.results = checks('running');
        return done({ jobId: this.#next('job'), state: 'queued' } satisfies ProcedureOutput<'checks.run'>);
      }
      case 'dbApproval.issue': {
        const p = this.#find(input);
        if (!p) return fail('NOT_FOUND', 'not_found');
        if (input['generation'] !== p.workspace.generation) return fail('CONFLICT', 'stale_generation');
        const token = base64url(this.#random(32));
        const binding = { projectId: p.project.projectId, generation: p.workspace.generation, planDigest: input['planDigest'] as string };
        const record: ApprovalRecord = { approvalId: this.#next('appr'), binding, expiresAt: now + DEFAULT_APPROVAL_TTL_MS, usedAt: null };
        this.#approvals.set(token, record);
        return done({ approvalId: record.approvalId, token, expiresAt: record.expiresAt, binding } satisfies ProcedureOutput<'dbApproval.issue'>);
      }
    }
  }
}
