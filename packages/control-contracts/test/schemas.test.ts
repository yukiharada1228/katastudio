// E04-04-AT01: correct responses pass; responses with unknown state values or missing fields are rejected.
import { describe, expect, it } from 'vitest';
import {
  CheckResultSchema,
  ChecksListOutputSchema,
  GraphGetOutputSchema,
  PROCEDURES,
  ProjectListOutputSchema,
  ProjectSchema,
  WorkspaceStatusOutputSchema,
  WorkspaceViewSchema,
  checkResponse,
} from '../src/index.ts';
import { ENVELOPE_COMPLETE, ENVELOPE_FAILED, ENVELOPE_STALE, SCENARIO_NAMES, checks, project, scenario } from '../mocks/index.ts';

const omit = <T extends object>(o: T, k: keyof T): unknown => {
  const c = { ...o } as Record<string, unknown>;
  delete c[k as string];
  return c;
};

describe('positive examples pass', () => {
  it('every scenario fixture conforms to the output schemas', () => {
    for (const name of SCENARIO_NAMES)
      for (const p of scenario(name).projects) {
        expect(ProjectSchema.safeParse(p.project).success, name).toBe(true);
        expect(WorkspaceStatusOutputSchema.safeParse({ workspace: p.workspace, readiness: p.readiness }).success, name).toBe(true);
        expect(GraphGetOutputSchema.safeParse(p.graph).success, name).toBe(true);
        expect(ChecksListOutputSchema.safeParse({ currentRevision: p.checks.currentRevision, results: p.checks.results }).success, name).toBe(true);
      }
  });

  it('graph fixtures also pass the graph contract cross-element rules through checkResponse', () => {
    for (const envelope of [ENVELOPE_COMPLETE, ENVELOPE_STALE, ENVELOPE_FAILED]) {
      const r = checkResponse('graph.get', 200, { result: { data: { state: 'available', refreshing: false, envelope } } });
      expect(r.ok, JSON.stringify(r)).toBe(true);
    }
  });

  it('accepts every check status in its consistent shape', () => {
    for (const k of ['not_run', 'passed', 'failed', 'stale', 'running'] as const)
      for (const r of checks(k)) expect(CheckResultSchema.safeParse(r).success, `${k}/${r.checkId}`).toBe(true);
  });

  it('accepts an empty project list', () => {
    expect(ProjectListOutputSchema.safeParse({ items: [], nextCursor: null }).success).toBe(true);
  });
});

describe('negative examples are rejected', () => {
  it('unknown state values', () => {
    expect(WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'sleeping', generation: 1 }).success).toBe(false);
    expect(ProjectSchema.safeParse(project({ initialization: { state: 'done' } as never })).success).toBe(false);
    expect(GraphGetOutputSchema.safeParse({ state: 'unknown' }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...checks('passed')[0], status: 'ok' }).success).toBe(false);
    expect(
      WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'error', generation: 1, reason: { code: 'oom' } }).success,
    ).toBe(false);
    expect(GraphGetOutputSchema.safeParse({ state: 'available', refreshing: false, envelope: { ...ENVELOPE_COMPLETE, status: 'done' } }).success).toBe(false);
  });

  it('missing fields', () => {
    expect(ProjectSchema.safeParse(omit(project(), 'templateVersion')).success).toBe(false);
    expect(WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'running' }).success).toBe(false);
    expect(WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'provisioning', generation: 1 }).success).toBe(false);
    expect(WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'error', generation: 1 }).success).toBe(false);
    expect(ProjectListOutputSchema.safeParse({ items: [] }).success).toBe(false);
    expect(GraphGetOutputSchema.safeParse({ state: 'available', refreshing: false }).success).toBe(false);
    expect(CheckResultSchema.safeParse(omit(checks('passed')[0]!, 'stale')).success).toBe(false);
  });

  it('extra fields (e.g. an owner or a local path leaking into a response)', () => {
    expect(ProjectSchema.safeParse({ ...project(), owner: 'someone' }).success).toBe(false);
    expect(ProjectSchema.safeParse({ ...project(), path: '/home/user/app' }).success).toBe(false);
    expect(WorkspaceViewSchema.safeParse({ workspaceId: 'todo-app', status: 'running', generation: 1, reason: { code: 'stop_failed' } }).success).toBe(false);
  });

  it('inconsistent check results (success cannot be faked, UX-05)', () => {
    const passed = checks('passed')[0]!;
    expect(CheckResultSchema.safeParse({ ...passed, findings: { errors: 1, warnings: 0 } }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...passed, finishedAt: null }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...passed, revision: null }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...checks('not_run')[0]!, finishedAt: 1 }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...checks('not_run')[0]!, stale: true }).success).toBe(false);
    expect(CheckResultSchema.safeParse({ ...passed, startedAt: passed.finishedAt! + 1 }).success).toBe(false);
  });

  it('stale must match the revision: an old result cannot claim to be current, nor a current one stale (UX-05)', () => {
    const current = checks('passed')[0]!;
    const old = checks('stale')[0]!;
    const cur = current.revision!;
    const list = (currentRevision: string | null, results: unknown[]) => ChecksListOutputSchema.safeParse({ currentRevision, results }).success;
    expect(list(cur, [current, old])).toBe(true);
    // an older revision's success reported as current
    expect(list(cur, [{ ...old, stale: false }])).toBe(false);
    // the current revision's result reported as stale
    expect(list(cur, [{ ...current, stale: true }])).toBe(false);
    // results with a revision while the project has none
    expect(list(null, [current])).toBe(false);
    expect(list(null, checks('not_run'))).toBe(true);
  });

  it('a graph that breaks the graph contract cross-element rules fails checkResponse', () => {
    const dangling = {
      ...ENVELOPE_COMPLETE,
      edges: [
        {
          id: 'imports:file:src/index.ts->file:src/missing.ts',
          kind: 'imports',
          from: 'file:src/index.ts',
          to: 'file:src/missing.ts',
          resolutionStatus: 'resolved',
          sources: [],
          attributes: {},
        },
      ],
    };
    const r = checkResponse('graph.get', 200, { result: { data: { state: 'available', refreshing: false, envelope: dangling } } });
    expect(r.ok).toBe(false);
  });

  it('a success body without the envelope, or a non-200 status with a success body, fails checkResponse', () => {
    expect(checkResponse('project.list', 200, { items: [], nextCursor: null }).ok).toBe(false);
    expect(checkResponse('project.list', 500, { result: { data: { items: [], nextCursor: null } } }).ok).toBe(false);
  });
});

describe('inputs', () => {
  it('rejects bad IDs, idempotency keys and blank names', () => {
    expect(PROCEDURES['project.get'].input.safeParse({ projectId: '../etc' }).success).toBe(false);
    expect(PROCEDURES['project.create'].input.safeParse({ idempotencyKey: 'short' }).success).toBe(false);
    expect(PROCEDURES['project.rename'].input.safeParse({ projectId: 'todo-app', name: '   ', idempotencyKey: 'k-12345678' }).success).toBe(false);
    expect(PROCEDURES['project.rename'].input.safeParse({ projectId: 'todo-app', name: 'a‮b', idempotencyKey: 'k-12345678' }).success).toBe(false);
    expect(PROCEDURES['graph.get'].input.safeParse({ projectId: 'todo-app', view: 'all' }).success).toBe(false);
    expect(PROCEDURES['workspace.stop'].input.safeParse({ projectId: 'todo-app', generation: -1, idempotencyKey: 'k-12345678' }).success).toBe(false);
  });
});
