import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { formatEnvelopeGolden, formatGolden, shuffled, type VisitOrder } from '@katastudio/analyzer-core';
import { validateRules, type ArchitectureRules } from '@katastudio/graph-contract';
import { afterAll } from 'vitest';
import { evaluateArchitecture, extractImports, toImportGraph, type ArchitectureReport, type Extraction } from '../src/index.ts';

const created: string[] = [];
afterAll(() => {
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

/** Creates a throwaway project from { 'relative/path': contents } and returns its absolute root. */
export function tmpProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'kata-analyzer-ts-'));
  created.push(root);
  for (const [rel, body] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
  }
  return root;
}

export const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');
/** design §10.4 fixtures (analyzer-core); the architecture rules sit next to project/ */
export const FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer');
/** E16-01 fixtures that §10.4 does not name (alias/barrel, three-file cycle, unresolved alias, modules) */
export const ARCH_FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer-architecture');

/** The validation date of the fixture rules: a constant, so that the result never depends on the clock. */
export const TODAY = '2026-12-10';

/** The test canary (built at run time so that this file does not trip `npm run check:secrets`). */
export const CANARY = ['KATA', 'CANARY', 'e1601analyzerts'].join('_');

export interface FixtureCase {
  id: string;
  dir: string;
}

export const SECTION_10_4_CASES = ['reservation-domain', 'forbidden-import', 'path-alias', 'type-only-import', 'import-cycle', 'dynamic-import', 'syntax-error', 'symlink', 'huge-file'];
export const EXTRA_CASES = ['alias-barrel', 'cycle-three', 'unresolved', 'modules', 'edge-kinds'];

export const caseDir = (id: string): string => (SECTION_10_4_CASES.includes(id) ? join(FIXTURES_ROOT, id) : join(ARCH_FIXTURES_ROOT, id));

export function fixtureRules(id: string): ArchitectureRules {
  const r = validateRules(JSON.parse(readFileSync(join(caseDir(id), 'architecture', 'rules.json'), 'utf8')), { today: TODAY });
  if (!r.ok) throw new Error(`${id}: invalid fixture rules: ${JSON.stringify(r.issues)}`);
  return r.rules;
}

/** analyzer-core's per-fixture enumeration options (huge-file lowers maxFileBytes to 4096) */
export function fixtureMaxFileBytes(id: string): number | undefined {
  if (!SECTION_10_4_CASES.includes(id)) return undefined;
  const m = JSON.parse(readFileSync(join(caseDir(id), 'fixture.json'), 'utf8')) as { enumerate?: { maxFileBytes?: number } };
  return m.enumerate?.maxFileBytes;
}

export interface Analysis {
  extraction: Extraction;
  report: ArchitectureReport;
}

/** Runs both stages from scratch, visiting files and edges in `order`. */
export function analyze(id: string, order?: VisitOrder): Analysis {
  const maxFileBytes = fixtureMaxFileBytes(id);
  const extraction = extractImports(join(caseDir(id), 'project'), { ...(order ? { order } : {}), ...(maxFileBytes !== undefined ? { maxFileBytes } : {}) });
  const seed = order?.startsWith('shuffle:') ? Number(order.slice('shuffle:'.length)) : null;
  const report = evaluateArchitecture(fixtureRules(id), extraction, {
    arrangeEdges: (edges) => (order === 'reverse' ? [...edges].reverse() : seed !== null ? shuffled(edges, seed) : [...edges]),
  });
  return { extraction, report };
}

export const graphText = (a: Analysis): string => formatEnvelopeGolden(toImportGraph(a.extraction));
export const reportText = (a: Analysis): string => formatGolden(a.report);
