// ADR-019 D-5 exception registry v1: validation and matching. Ported from spikes/e29-07/test/exceptions.test.ts.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { findException, unusedEntries, validateRegistry, validEntries, type ExceptionEntry, type Registry } from '../src/policy/exceptions.ts';
import { APP } from './helpers.ts';

const base: ExceptionEntry = {
  id: 'EX-1',
  file: 'packages/platform/db/sqlite-backup.ts',
  rules: ['db-policy/driver-import'],
  apis: ['node:sqlite'],
  purpose: 'backup-restore',
  reason: 'r',
  parameterization: 'p',
  leastPrivilege: 'l',
  expires: '2027-06-01',
  tests: ['test/sqlite-backup.test.ts'],
  approval: { by: 'repository-owner', date: '2026-12-10', evidence: 'PR #0' },
};
const reg = (...e: Partial<ExceptionEntry>[]): Registry => ({ version: 1, exceptions: e.map((x, i) => ({ ...base, id: `EX-${i}`, ...x })) });
const problems = (r: unknown, today = '2026-12-10') => validateRegistry(r, APP, today).map((p) => `${p.ruleId}: ${p.message}`);

test('a complete entry is valid and waives exactly its file, rule and api', () => {
  const r = reg({});
  assert.deepEqual(problems(r), []);
  const entries = validEntries(r, []);
  assert.equal(findException(entries, base.file, 'driver-import', 'node:sqlite')?.id, 'EX-0');
  assert.equal(findException(entries, base.file, 'driver-import', 'better-sqlite3'), undefined);
  assert.equal(findException(entries, 'packages/other.ts', 'driver-import', 'node:sqlite'), undefined);
  assert.equal(findException(entries, base.file, 'd1-binding-access', 'node:sqlite'), undefined);
});

test('expired entries are reported and waive nothing', () => {
  const r = reg({ expires: '2026-12-09' });
  const p = validateRegistry(r, APP, '2026-12-10');
  assert.ok(p.some((x) => x.ruleId === 'db-policy/exception-expired'));
  assert.equal(findException(validEntries(r, p), base.file, 'driver-import', 'node:sqlite'), undefined);
});

test('invalid entries: CRUD purpose, globs, wildcard apis, non-exceptable rules and apis, tests, validity, email', () => {
  const email = ['someone', 'example.invalid'].join('@'); // built at run time: no address in the repository
  assert.ok(problems(reg({ purpose: 'crud' as never })).some((m) => m.includes('purpose')));
  assert.ok(problems(reg({ file: 'packages/platform/**' })).some((m) => m.includes('exact')));
  assert.ok(problems(reg({ file: '../outside.ts' })).some((m) => m.includes('exact')));
  assert.ok(problems(reg({ apis: ['node:*'] })).some((m) => m.includes('wildcard')));
  assert.ok(problems(reg({ rules: ['db-policy/sql-replaceable'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ rules: ['db-policy/unresolved'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ rules: ['driver-import'] })).some((m) => m.includes('not a db-policy rule id')));
  assert.ok(problems(reg({ apis: ['db.transaction'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ apis: ['sql.raw'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ apis: ['db.$client'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ tests: ['test/missing.test.ts'] })).some((m) => m.includes('does not exist')));
  assert.ok(problems(reg({ tests: ['../app/test/sqlite-backup.test.ts'] })).some((m) => m.includes('does not exist')));
  assert.ok(problems(reg({ tests: [] })).some((m) => m.includes('at least one')));
  assert.ok(problems(reg({ expires: '2027-12-31' })).some((m) => m.includes('exceeds 180')));
  assert.ok(problems(reg({ approval: { by: email, date: '2026-12-10', evidence: 'x' } })).some((m) => m.includes('email')));
  assert.ok(problems(reg({ approval: undefined as never })).some((m) => m.includes('approval')));
  assert.ok(problems(reg({ reason: '' })).some((m) => m.includes('reason')));
  assert.ok(problems(reg({}, { id: 'EX-0' })).some((m) => m.includes('duplicate')));
  assert.ok(problems({ version: 2, exceptions: [] }).some((m) => m.includes('version')));
  assert.ok(problems({ version: 1 }).some((m) => m.includes('array')));
  assert.ok(problems(null).length > 0);
});

test('an invalid registry waives nothing at all', () => {
  const r = { version: 2, exceptions: [base] };
  assert.deepEqual(validEntries(r, validateRegistry(r, APP, '2026-12-10')), []);
});

test('non-exceptable rules and apis never match, even when an entry names them', () => {
  const entries: ExceptionEntry[] = [{ ...base, rules: ['db-policy/unresolved', 'db-policy/db-forbidden-member'], apis: ['dynamic-import', 'db.transaction'] }];
  assert.equal(findException(entries, base.file, 'unresolved', 'dynamic-import'), undefined);
  assert.equal(findException(entries, base.file, 'db-forbidden-member', 'db.transaction'), undefined);
});

test('entries that waive nothing in a run are reported as unused', () => {
  const entries = validEntries(reg({}), []);
  assert.deepEqual(unusedEntries(entries, new Set()).map((u) => u.ruleId), ['db-policy/exception-unused']);
  assert.deepEqual(unusedEntries(entries, new Set(['EX-0'])), []);
});
