// The §10.4 analyzer fixtures (tests/fixtures/analyzer): every fixture enumerates and hashes to byte-identical
// output across 10 visit orders, and the result matches the committed golden. CI runs this file on Linux and macOS
// (.github/workflows/ci.yml, job `determinism`), so a match on both is the two-OS determinism check (Test Plan Normal).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RevisionSchema } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import { arrange, checkGolden, checkVisitOrderDeterminism, computeRevision, formatGolden, goldenUpdateRequested } from '../src/index.ts';
import { FIXTURES_ROOT } from './helpers.ts';

/** design §10.4, in the order of the design document (the last two, Python optional and the cross-language contract mismatch, from E16-02). */
const EXPECTED_FIXTURES = [
  'reservation-domain',
  'forbidden-import',
  'path-alias',
  'type-only-import',
  'import-cycle',
  'dynamic-import',
  'composite-fk',
  'db-drift',
  'union-states',
  'ambiguous-function',
  'syntax-error',
  'huge-file',
  'symlink',
  'python-optional',
  'cross-language-contract-mismatch',
];

interface FixtureManifest {
  id: string;
  designItem: string;
  designRef: string;
  status: string;
  analyzers: string[];
  expectedOutputOwners: string[];
  enumerate?: { maxFileBytes?: number };
  expectations: string[];
}

const fixtureIds = readdirSync(FIXTURES_ROOT)
  .filter((n) => statSync(join(FIXTURES_ROOT, n)).isDirectory())
  .sort();
const manifest = (id: string): FixtureManifest => JSON.parse(readFileSync(join(FIXTURES_ROOT, id, 'fixture.json'), 'utf8')) as FixtureManifest;

function revisionText(id: string, reorder?: (names: string[]) => string[]): string {
  const m = manifest(id);
  const r = computeRevision(join(FIXTURES_ROOT, id, 'project'), { ...(m.enumerate ?? {}), ...(reorder ? { reorder } : {}) });
  return formatGolden(r, { roots: [FIXTURES_ROOT] });
}

describe('analyzer fixtures (design §10.4)', () => {
  it('has exactly one fixture per §10.4 item', () => {
    expect(fixtureIds).toEqual([...EXPECTED_FIXTURES].sort());
  });

  for (const id of EXPECTED_FIXTURES) {
    it(`${id}: manifest describes the case`, () => {
      const m = manifest(id);
      expect(m.id).toBe(id);
      expect(m.designRef).toBe('§10.4');
      expect(m.status).toBe('skeleton');
      expect(m.analyzers.length).toBeGreaterThan(0);
      expect(m.expectedOutputOwners.every((o) => /^E\d{2}-\d{2}$/.test(o))).toBe(true);
      expect(m.expectations.length).toBeGreaterThan(0);
    });

    it(`${id}: enumeration and revision are identical across 10 visit orders`, () => {
      const report = checkVisitOrderDeterminism((order) => revisionText(id, (names) => arrange(names, order)), 10);
      expect(report.orders).toContain('reverse');
      expect(report.identical).toBe(true);
      const parsed = JSON.parse(report.output) as { revision: string; partial: boolean; stable: boolean };
      expect(RevisionSchema.safeParse(parsed.revision).success).toBe(true);
      expect(parsed.stable).toBe(true);
    });
  }

  it('symlink: links are listed as skipped and their targets are not read', () => {
    const r = computeRevision(join(FIXTURES_ROOT, 'symlink', 'project'));
    expect(r.skipped).toEqual([
      { path: 'src/link.ts', type: 'symlink', reason: 'symlink' },
      { path: 'src/outside.ts', type: 'symlink', reason: 'symlink' },
    ]);
    expect(r.files.map((f) => f.path)).toEqual(['src/real.ts', 'src/use.ts', 'tsconfig.json']);
  });

  it('huge-file: the generated file is marked huge under the fixture limit', () => {
    const r = computeRevision(join(FIXTURES_ROOT, 'huge-file', 'project'), manifest('huge-file').enumerate ?? {});
    expect(r.files.find((f) => f.path === 'src/generated/table.ts')?.kind).toBe('huge');
  });

  it('matches the committed golden (tests/fixtures/analyzer/revisions.golden.json)', () => {
    const all = Object.fromEntries(EXPECTED_FIXTURES.map((id) => [id, JSON.parse(revisionText(id)) as unknown]));
    const text = formatGolden(all);
    expect(text).not.toContain(FIXTURES_ROOT);
    checkGolden(text, join(FIXTURES_ROOT, 'revisions.golden.json'), { update: goldenUpdateRequested() });
  });
});
