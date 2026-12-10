// Domain goldens (E15-01): for every fixture the domain report is byte-identical across visit orders and matches the
// committed golden. Update locally with UPDATE_GOLDEN=1 (refused in CI) and review the diff.
import { checkGolden, checkVisitOrderDeterminism, goldenUpdateRequested } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './helpers.ts';
import { ALL_DOMAIN_CASES, analyzeDomainCase, domainGoldenPath, domainGoldenText } from './domain-helpers.ts';

describe('domain goldens', () => {
  for (const id of ALL_DOMAIN_CASES) {
    it(`${id}: identical across visit orders and equal to the golden`, () => {
      const r = checkVisitOrderDeterminism((order) => domainGoldenText(id, analyzeDomainCase(id, order)), 3);
      expect(r.identical).toBe(true);
      expect(r.output).not.toContain(REPO_ROOT);
      expect(r.output).not.toMatch(/\/Users\/|\/home\/|[A-Z]:\\\\/);
      checkGolden(r.output, domainGoldenPath(id), { update: goldenUpdateRequested() });
    });
  }
});
