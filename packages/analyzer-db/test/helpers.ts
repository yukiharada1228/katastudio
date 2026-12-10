import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { formatEnvelopeGolden, formatGolden, type VisitOrder } from '@katastudio/analyzer-core';
import { afterAll } from 'vitest';
import { extractDbSchema, toDbGraph, type DbSchemaReport, type ExtractOptions } from '../src/index.ts';

const created: string[] = [];
afterAll(() => {
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

/** Creates a throwaway project from { 'relative/path': contents } and returns its absolute root. */
export function tmpProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'kata-analyzer-db-'));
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
/** E14-01 fixtures that §10.4 does not name */
export const DB_FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer-db');
export const STARTER = join(REPO_ROOT, 'packages', 'starter');

/** The test canary (built at run time so that this file does not trip `npm run check:secrets`). */
export const CANARY = ['KATA', 'CANARY', 'e1401analyzerdb'].join('_');

export const SECTION_10_4_CASES = ['composite-fk', 'db-drift'];
export const EXTRA_CASES = ['constraints', 'dynamic-columns', 'relations-only', 'define-relations', 'self-reference', 'empty', 'syntax-error', 'helper-columns'];

export const caseDir = (id: string): string => (SECTION_10_4_CASES.includes(id) ? join(FIXTURES_ROOT, id) : join(DB_FIXTURES_ROOT, id));

export function analyzeCase(id: string, order?: VisitOrder, options: ExtractOptions = {}): DbSchemaReport {
  return extractDbSchema(join(caseDir(id), 'project'), { ...options, ...(order ? { order } : {}) });
}

export const reportText = (r: DbSchemaReport): string => formatGolden(r);
export const graphText = (r: DbSchemaReport): string => formatEnvelopeGolden(toDbGraph(r));
