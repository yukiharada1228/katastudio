// Golden tests: for every fixture, the report and the graph envelope are byte-identical across visit orders and match
// the committed golden files. Update locally with UPDATE_GOLDEN=1 (refused in CI) and review the diff
// (packages/analyzer-core README, "更新手順").
import { join } from 'node:path';
import { checkGolden, checkVisitOrderDeterminism, goldenUpdateRequested } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { analyzeCase, caseDir, EXTRA_CASES, graphText, REPO_ROOT, reportText, SECTION_10_4_CASES } from './helpers.ts';

describe('analyzer-python goldens', () => {
  for (const id of [...SECTION_10_4_CASES, ...EXTRA_CASES]) {
    it(`${id}: identical across visit orders and equal to the golden`, () => {
      const report = checkVisitOrderDeterminism((order) => reportText(analyzeCase(id, order)), 10);
      const graph = checkVisitOrderDeterminism((order) => graphText(analyzeCase(id, order)), 3);
      expect(report.identical).toBe(true);
      expect(graph.identical).toBe(true);
      for (const text of [report.output, graph.output]) {
        expect(text).not.toContain(REPO_ROOT);
        expect(text).not.toMatch(/\/Users\/|\/home\/|[A-Z]:\\\\/);
      }
      const update = goldenUpdateRequested();
      checkGolden(report.output, join(caseDir(id), 'expected', 'analyzer-python.report.golden.json'), { update });
      checkGolden(graph.output, join(caseDir(id), 'expected', 'analyzer-python.graph.golden.json'), { update });
    });
  }
});
