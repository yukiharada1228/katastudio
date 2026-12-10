import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import type { Finding } from '../src/checker.ts';
import { applyRegistry, validateRegistry, type ExceptionEntry, type Registry } from '../src/exceptions.ts';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../fixtures/app');
const base: ExceptionEntry = {
  id: 'EX-1',
  file: 'src/infrastructure/backup/sqlite-backup.ts',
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
const problems = (r: Registry, today = '2026-12-10') => validateRegistry(r, ROOT, today).map((p) => `${p.ruleId}: ${p.message}`);
const finding = (o: Partial<Finding>): Finding => ({
  ruleId: 'db-policy/driver-import', severity: 'error', status: 'violation', api: 'node:sqlite', message: '',
  sourcePath: base.file, sourceRange: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } }, ...o,
});

test('a complete entry is valid and waives exactly its file/rule/api', () => {
  const r = reg({});
  assert.deepEqual(problems(r), []);
  const fs = [finding({}), finding({ api: 'better-sqlite3' }), finding({ sourcePath: 'src/other.ts' })];
  assert.deepEqual(applyRegistry(fs, r, []), []);
  assert.deepEqual(fs.map((f) => f.status), ['excepted', 'violation', 'violation']);
});

test('expired entries fail and waive nothing', () => {
  const r = reg({ expires: '2026-12-09' });
  const p = validateRegistry(r, ROOT, '2026-12-10');
  assert.ok(p.some((x) => x.ruleId === 'db-policy/exception-expired'));
  const fs = [finding({})];
  applyRegistry(fs, r, p);
  assert.equal(fs[0]!.status, 'violation');
});

test('invalid entries: CRUD purpose, globs, wildcard apis, non-exceptable rules/apis, missing tests, long validity, email', () => {
  assert.ok(problems(reg({ purpose: 'crud' as never })).some((m) => m.includes('purpose')));
  assert.ok(problems(reg({ file: 'src/infrastructure/**' })).some((m) => m.includes('exact file')));
  assert.ok(problems(reg({ apis: ['node:*'] })).some((m) => m.includes('wildcard')));
  assert.ok(problems(reg({ rules: ['db-policy/sql-replaceable'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ apis: ['db.transaction'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ apis: ['sql.raw'] })).some((m) => m.includes('cannot be waived')));
  assert.ok(problems(reg({ tests: ['test/missing.test.ts'] })).some((m) => m.includes('does not exist')));
  assert.ok(problems(reg({ tests: [] })).some((m) => m.includes('at least one')));
  assert.ok(problems(reg({ expires: '2027-12-31' })).some((m) => m.includes('exceeds 180')));
  assert.ok(problems(reg({ approval: { by: 'someone@example.com', date: '2026-12-10', evidence: 'x' } })).some((m) => m.includes('email')));
  assert.ok(problems(reg({ approval: undefined as never })).some((m) => m.includes('approval')));
  assert.ok(problems(reg({ reason: '' })).some((m) => m.includes('reason')));
  assert.ok(problems(reg({}, { id: 'EX-0' })).some((m) => m.includes('duplicate')));
});

test('unused entries are reported', () => {
  const r = reg({});
  const unused = applyRegistry([], r, []);
  assert.deepEqual(unused.map((u) => u.ruleId), ['db-policy/exception-unused']);
});

test('non-exceptable findings stay violations even when an entry matches textually', () => {
  const r: Registry = { version: 1, exceptions: [{ ...base, rules: ['db-policy/unresolved'] }] };
  const fs = [finding({ ruleId: 'db-policy/unresolved', status: 'unresolved' })];
  applyRegistry(fs, r, []);
  assert.equal(fs[0]!.status, 'unresolved');
});
