import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { formatEnvelopeGolden, formatGolden, type VisitOrder } from '@katastudio/analyzer-core';
import { validateEnvelope, type GraphEnvelope } from '@katastudio/graph-contract';
import { afterAll } from 'vitest';
import { analyzePython, findInterpreter, PYTHON_PARSER_VERSION, toPythonGraph, type AnalyzeOptions, type ContractConfig, type PythonReport } from '../src/index.ts';

const created: string[] = [];
afterAll(() => {
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

/** Creates a throwaway project from { 'relative/path': contents } and returns its absolute root. */
export function tmpProject(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(join(tmpdir(), 'kata-analyzer-python-'));
  created.push(root);
  for (const [rel, body] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
  }
  return root;
}

export const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');
/** design §10.4 fixtures shared by the analyzers (analyzer-core) */
export const FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer');
/** E16-02 fixtures that §10.4 does not name */
export const PY_FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer-python');
export const STARTER_PYTHON = join(REPO_ROOT, 'packages', 'starter-python');

/** The test canary (built at run time so that this file does not trip `npm run check:secrets`). */
export const CANARY = ['KATA', 'CANARY', 'e1602analyzerpython'].join('_');

export const SECTION_10_4_CASES = ['python-optional', 'cross-language-contract-mismatch'];
export const EXTRA_CASES = ['module-installed', 'dynamic-import', 'syntax-error'];

export const caseDir = (id: string): string => (SECTION_10_4_CASES.includes(id) ? join(FIXTURES_ROOT, id) : join(PY_FIXTURES_ROOT, id));

/** The interpreter the tests parse with. Tests that need it fail (they are not skipped) when it is missing. */
export function interpreter(): string {
  const p = findInterpreter(PYTHON_PARSER_VERSION);
  if (p === null) throw new Error(`CPython ${PYTHON_PARSER_VERSION} is required for these tests: uv python install ${PYTHON_PARSER_VERSION}`);
  return p;
}

export function caseOptions(id: string): AnalyzeOptions {
  const config = join(caseDir(id), 'analyzer-python.json');
  if (!existsSync(config)) return {};
  return { contracts: (JSON.parse(readFileSync(config, 'utf8')) as { contracts: ContractConfig[] }).contracts };
}

export function analyzeCase(id: string, order?: VisitOrder): PythonReport {
  return analyzePython(join(caseDir(id), 'project'), { ...caseOptions(id), ...(order ? { order } : {}) });
}

export const reportText = (r: PythonReport): string => formatGolden(r);
export const graphText = (r: PythonReport): string => formatEnvelopeGolden(toPythonGraph(r));

export function validGraph(r: PythonReport): GraphEnvelope {
  const g = toPythonGraph(r);
  const v = validateEnvelope(g);
  if (!v.ok) throw new Error(JSON.stringify(v.issues, null, 2));
  return g;
}
