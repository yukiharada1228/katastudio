// Mock data. Every value here is fictional and every object is validated against the contract schemas by
// test/fixtures.test.ts. No personal data, no real paths, no secrets.
import type { GraphEnvelope } from '@katastudio/graph-contract';
import type { CheckResult, Project } from '../src/index.ts';

/** Fixed clock of the mocks (2026-12-01T00:00:00Z), so responses are deterministic. */
export const MOCK_NOW = Date.UTC(2026, 11, 1);
export const MOCK_TEMPLATE_VERSION = '0.1.0';

const rev = (hexDigit: string): string => `sha256:${hexDigit.repeat(64)}`;
export const REVISION_CURRENT = rev('a');
export const REVISION_PREVIOUS = rev('b');
export const REVISION_VERIFIED = rev('c');

export const PROJECT_ID = 'todo-app';
export const SECOND_PROJECT_ID = 'reading-log';

export function project(overrides: Partial<Project> = {}): Project {
  return {
    projectId: PROJECT_ID,
    name: 'Todo app',
    templateVersion: MOCK_TEMPLATE_VERSION,
    initialization: { state: 'ready' },
    createdAt: MOCK_NOW - 86_400_000,
    updatedAt: MOCK_NOW - 3_600_000,
    ...overrides,
  };
}

const ANALYZER = '@katastudio/analyzer-ts@0.1.0';

/** A complete, current result: one file with one function. */
export const ENVELOPE_COMPLETE: GraphEnvelope = {
  schemaVersion: 1,
  analyzerVersion: ANALYZER,
  revision: REVISION_CURRENT,
  verifiedRevision: REVISION_CURRENT,
  status: 'complete',
  stale: false,
  coverage: { filesTotal: 1, filesAnalyzed: 1, filesFailed: 0, filesSkipped: 0 },
  files: [{ path: 'src/index.ts', status: 'analyzed', lineCount: 3 }],
  nodes: [{ id: 'file:src/index.ts', kind: 'file', label: 'index.ts', path: 'src/index.ts', sources: [], attributes: { language: 'typescript' } }],
  edges: [],
  diagnostics: [],
};

/** The last good result of an older revision, partial, shown with a stale mark. */
export const ENVELOPE_STALE: GraphEnvelope = {
  schemaVersion: 1,
  analyzerVersion: ANALYZER,
  revision: REVISION_PREVIOUS,
  verifiedRevision: REVISION_VERIFIED,
  status: 'partial',
  stale: true,
  coverage: { filesTotal: 2, filesAnalyzed: 1, filesFailed: 1, filesSkipped: 0 },
  files: [
    { path: 'src/broken.ts', status: 'failed', lineCount: 5 },
    { path: 'src/index.ts', status: 'analyzed', lineCount: 3 },
  ],
  nodes: [
    { id: 'file:src/broken.ts', kind: 'file', label: 'broken.ts', path: 'src/broken.ts', sources: [], attributes: { language: 'typescript' } },
    { id: 'file:src/index.ts', kind: 'file', label: 'index.ts', path: 'src/index.ts', sources: [], attributes: { language: 'typescript' } },
  ],
  edges: [],
  diagnostics: [{ code: 'analysis.file-failed', severity: 'warning', message: 'One file could not be analyzed.', evidence: [], relatedIds: [] }],
};

/** An analysis that failed as a whole. */
export const ENVELOPE_FAILED: GraphEnvelope = {
  schemaVersion: 1,
  analyzerVersion: ANALYZER,
  revision: REVISION_CURRENT,
  verifiedRevision: null,
  status: 'failed',
  stale: false,
  coverage: { filesTotal: 1, filesAnalyzed: 0, filesFailed: 1, filesSkipped: 0 },
  files: [{ path: 'src/index.ts', status: 'failed', lineCount: 3 }],
  nodes: [],
  edges: [],
  diagnostics: [{ code: 'analysis.limit-exceeded', severity: 'error', message: 'Analysis stopped: the time limit was exceeded.', evidence: [], relatedIds: [] }],
};

const CHECKS = [
  ['typecheck', 'Type check'],
  ['lint', 'Lint'],
  ['test', 'Tests'],
] as const;

export function checks(kind: 'not_run' | 'passed' | 'failed' | 'stale' | 'running'): CheckResult[] {
  return CHECKS.map(([checkId, title], i): CheckResult => {
    const ran = { revision: REVISION_CURRENT, stale: false, startedAt: MOCK_NOW - 60_000, finishedAt: MOCK_NOW - 30_000 };
    switch (kind) {
      case 'not_run':
        return { checkId, title, status: 'not_run', revision: null, stale: false, startedAt: null, finishedAt: null, findings: { errors: 0, warnings: 0 } };
      case 'passed':
        return { checkId, title, status: 'passed', ...ran, findings: { errors: 0, warnings: 0 } };
      case 'failed':
        return i === 2
          ? { checkId, title, status: 'failed', ...ran, findings: { errors: 2, warnings: 0 } }
          : { checkId, title, status: 'passed', ...ran, findings: { errors: 0, warnings: 1 } };
      case 'stale':
        return { checkId, title, status: 'passed', ...ran, revision: REVISION_PREVIOUS, stale: true, findings: { errors: 0, warnings: 0 } };
      case 'running':
        return { checkId, title, status: i === 0 ? 'running' : 'queued', revision: REVISION_CURRENT, stale: false, startedAt: i === 0 ? MOCK_NOW - 5_000 : null, finishedAt: null, findings: { errors: 0, warnings: 0 } };
    }
  });
}
