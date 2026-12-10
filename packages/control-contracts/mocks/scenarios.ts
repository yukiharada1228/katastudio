// Named states of the mock backend (UX-05: empty list, starting, failure, un-analysed, stale, ...). Each scenario is
// the initial state of one createMockApi(); mutations then change that state like the real server would.
import type { CheckResult, GraphGetOutput, Project, WorkspaceViewContract } from '../src/index.ts';
import {
  ENVELOPE_COMPLETE,
  ENVELOPE_FAILED,
  ENVELOPE_STALE,
  MOCK_NOW,
  PROJECT_ID,
  REVISION_CURRENT,
  SECOND_PROJECT_ID,
  checks,
  project,
} from './fixtures.ts';

export type Readiness = 'ready' | 'not_ready' | 'unknown';

export interface MockProject {
  project: Project;
  workspace: WorkspaceViewContract;
  readiness: Readiness;
  graph: GraphGetOutput;
  checks: { currentRevision: string | null; results: CheckResult[] };
}

export interface ScenarioState {
  /** Every call fails this way before reaching a procedure. */
  readonly outage: 'unavailable' | 'unauthorized' | null;
  readonly projects: readonly MockProject[];
}

export const SCENARIO_NAMES = [
  'empty',
  'ready',
  'initializing',
  'initFailed',
  'starting',
  'retrying',
  'failure',
  'unanalyzed',
  'analyzing',
  'stale',
  'unavailable',
  'unauthorized',
] as const;
export type ScenarioName = (typeof SCENARIO_NAMES)[number];

const running = (generation = 1): WorkspaceViewContract => ({ workspaceId: PROJECT_ID, status: 'running', generation });

function base(over: Partial<MockProject> = {}): MockProject {
  return {
    project: project(),
    workspace: running(),
    readiness: 'ready',
    graph: { state: 'available', refreshing: false, envelope: ENVELOPE_COMPLETE },
    checks: { currentRevision: REVISION_CURRENT, results: checks('passed') },
    ...over,
  };
}

const notAnalyzed = { graph: { state: 'not_analyzed' } as const, checks: { currentRevision: REVISION_CURRENT, results: checks('not_run') } };

export function scenario(name: ScenarioName): ScenarioState {
  const ok = (projects: MockProject[]): ScenarioState => ({ outage: null, projects });
  switch (name) {
    case 'empty':
      return ok([]);
    case 'ready':
      return ok([
        base(),
        base({
          project: project({ projectId: SECOND_PROJECT_ID, name: 'Reading log', createdAt: MOCK_NOW - 172_800_000 }),
          workspace: { workspaceId: SECOND_PROJECT_ID, status: 'stopped', generation: 4 },
          readiness: 'not_ready',
        }),
      ]);
    case 'initializing':
      return ok([
        base({
          project: project({ initialization: { state: 'running' } }),
          workspace: { workspaceId: PROJECT_ID, status: 'new', generation: 0 },
          readiness: 'unknown',
          graph: { state: 'not_analyzed' },
          checks: { currentRevision: null, results: checks('not_run') },
        }),
      ]);
    case 'initFailed':
      return ok([
        base({
          project: project({ initialization: { state: 'failed', failure: 'dependency_install_failed' } }),
          workspace: { workspaceId: PROJECT_ID, status: 'new', generation: 0 },
          readiness: 'unknown',
          graph: { state: 'not_analyzed' },
          checks: { currentRevision: null, results: checks('not_run') },
        }),
      ]);
    case 'starting':
      return ok([base({ workspace: { workspaceId: PROJECT_ID, status: 'provisioning', generation: 1, attempt: 1 }, readiness: 'not_ready', ...notAnalyzed })]);
    case 'retrying':
      return ok([
        base({
          workspace: { workspaceId: PROJECT_ID, status: 'provisioning', generation: 2, attempt: 2, retryAt: MOCK_NOW + 2_000 },
          readiness: 'not_ready',
          ...notAnalyzed,
        }),
      ]);
    case 'failure':
      return ok([
        base({
          workspace: { workspaceId: PROJECT_ID, status: 'error', generation: 5, reason: { code: 'launch_failed', attempts: 5 } },
          readiness: 'not_ready',
          graph: { state: 'available', refreshing: false, envelope: ENVELOPE_FAILED },
          checks: { currentRevision: REVISION_CURRENT, results: checks('failed') },
        }),
      ]);
    case 'unanalyzed':
      return ok([base(notAnalyzed)]);
    case 'analyzing':
      return ok([base({ ...notAnalyzed, graph: { state: 'analyzing', startedAt: MOCK_NOW - 3_000 } })]);
    case 'stale':
      return ok([
        base({
          graph: { state: 'available', refreshing: true, envelope: ENVELOPE_STALE },
          checks: { currentRevision: REVISION_CURRENT, results: checks('stale') },
        }),
      ]);
    case 'unavailable':
      return { outage: 'unavailable', projects: [base()] };
    case 'unauthorized':
      return { outage: 'unauthorized', projects: [base()] };
  }
}
