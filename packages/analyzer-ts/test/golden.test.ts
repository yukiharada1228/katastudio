// Golden tests: for every fixture, the import graph (a graph-contract envelope) and the architecture report are
// byte-identical across visit orders and match the committed golden files. Update locally with UPDATE_GOLDEN=1
// (refused in CI) and review the diff (packages/analyzer-core README, "更新手順").
import { join } from 'node:path';
import { checkGolden, checkVisitOrderDeterminism, goldenUpdateRequested } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { analyze, caseDir, EXTRA_CASES, graphText, REPO_ROOT, reportText, SECTION_10_4_CASES } from './helpers.ts';

/** runs per fixture: 10 (sorted, reverse, shuffles) for the cycle fixtures, 3 for the others to bound CI time */
const runsOf = (id: string): number => (id === 'import-cycle' || id === 'cycle-three' || id === 'modules' ? 10 : 3);

describe('architecture goldens', () => {
  for (const id of [...SECTION_10_4_CASES, ...EXTRA_CASES]) {
    it(`${id}: identical across visit orders and equal to the golden`, () => {
      const graph = checkVisitOrderDeterminism((order) => graphText(analyze(id, order)), runsOf(id));
      const report = checkVisitOrderDeterminism((order) => reportText(analyze(id, order)), runsOf(id));
      expect(graph.identical).toBe(true);
      expect(report.identical).toBe(true);
      // no machine-specific path in any output
      for (const text of [graph.output, report.output]) {
        expect(text).not.toContain(REPO_ROOT);
        expect(text).not.toMatch(/\/Users\/|\/home\/|[A-Z]:\\\\/);
      }
      const update = goldenUpdateRequested();
      checkGolden(graph.output, join(caseDir(id), 'expected', 'analyzer-ts.imports.golden.json'), { update });
      checkGolden(report.output, join(caseDir(id), 'expected', 'analyzer-ts.architecture.golden.json'), { update });
    });
  }
});
