// Fixtures of the domain analysis (E15-01). The goldens are `analyzer-ts.domain.golden.json` next to each case.
import { join } from 'node:path';
import { formatGolden, type VisitOrder } from '@katastudio/analyzer-core';
import { analyzeDomain, type DomainReport } from '../src/index.ts';
import { FIXTURES_ROOT, REPO_ROOT } from './helpers.ts';

/** design §10.4 fixtures that the domain analysis reads (tests/fixtures/analyzer/<case>) */
export const DOMAIN_SECTION_10_4_CASES = ['reservation-domain', 'union-states', 'ambiguous-function'];
/** E15-01 fixtures that §10.4 does not name (tests/fixtures/analyzer-domain/<case>) */
export const DOMAIN_EXTRA_CASES = ['markers', 'transitions', 'unresolved', 'no-kit'];
/** the booking fixture of the generated-app template (E10-02), analyzed in place with the starter's inner tsconfig */
export const STARTER_BOOKING = 'starter-booking';
export const ALL_DOMAIN_CASES = [...DOMAIN_SECTION_10_4_CASES, ...DOMAIN_EXTRA_CASES, STARTER_BOOKING];

export const DOMAIN_FIXTURES_ROOT = join(REPO_ROOT, 'tests', 'fixtures', 'analyzer-domain');
export const STARTER_BOOKING_ROOT = join(REPO_ROOT, 'packages', 'starter', 'test', 'fixtures', 'booking');
/** packages/starter/tsconfig.inner.json, relative to the booking fixture: shared, domain and application without packages */
export const STARTER_BOOKING_TSCONFIG = '../../../tsconfig.inner.json';

export const domainCaseDir = (id: string): string => (DOMAIN_SECTION_10_4_CASES.includes(id) ? join(FIXTURES_ROOT, id) : join(DOMAIN_FIXTURES_ROOT, id));
export const domainGoldenPath = (id: string): string => join(domainCaseDir(id), 'expected', 'analyzer-ts.domain.golden.json');

export function analyzeDomainCase(id: string, order?: VisitOrder): DomainReport {
  const opts = order ? { order } : {};
  if (id === STARTER_BOOKING) return analyzeDomain(STARTER_BOOKING_ROOT, { ...opts, tsconfig: STARTER_BOOKING_TSCONFIG });
  return analyzeDomain(join(domainCaseDir(id), 'project'), opts);
}

/**
 * The golden text. The starter fixture is edited by other issues (application, adapters, tests), which changes its
 * revision without changing its domain; its golden replaces the revision with a placeholder so that only a change of
 * the domain result breaks it. Every other golden pins the revision.
 */
export function domainGoldenText(id: string, report: DomainReport): string {
  return formatGolden(id === STARTER_BOOKING ? { ...report, revision: '<revision of packages/starter/test/fixtures/booking>' } : report);
}
