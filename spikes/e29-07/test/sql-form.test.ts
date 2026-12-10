import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifySqlTemplate } from '../src/sql-form.ts';

const rules = (parts: string[], kinds: Parameters<typeof classifySqlTemplate>[1] = [], o = {}) =>
  classifySqlTemplate(parts, kinds, o).issues.map((i) => i.ruleId).sort();

test('expression form E: allowlisted function, CASE, CAST, arithmetic, ||', () => {
  assert.equal(classifySqlTemplate(['COALESCE(', ', 0)'], ['column']).form, 'E');
  assert.equal(classifySqlTemplate(['CASE WHEN ', ' THEN ', ' ELSE ', ' END'], ['sql', 'primitive', 'primitive']).form, 'E');
  assert.equal(classifySqlTemplate(['CAST(', ' AS TEXT) = ', ''], ['column', 'primitive']).form, 'E');
  assert.equal(classifySqlTemplate(['', ' + 1'], ['column']).form, 'E');
  assert.equal(classifySqlTemplate(["',' || ", " || ','"], ['column']).form, 'E');
  assert.equal(classifySqlTemplate(["json_extract(", ", '$.a') = ", ''], ['column', 'primitive']).form, 'E');
});

test('constant form K: one literal, NULL or bound primitive', () => {
  assert.equal(classifySqlTemplate(["'job'"], []).form, 'K');
  assert.equal(classifySqlTemplate(['NULL'], []).form, 'K');
  assert.equal(classifySqlTemplate(['-1'], []).form, 'K');
  assert.equal(classifySqlTemplate(['', ''], ['primitive']).form, 'K');
  assert.equal(classifySqlTemplate(['', ''], ['placeholder']).form, 'K');
});

test('replaceable: builder operators and pointless wraps', () => {
  assert.deepEqual(rules(['', ' = ', ''], ['column', 'primitive']), ['db-policy/sql-replaceable']);
  assert.deepEqual(rules(['', ' IS NULL'], ['column']), ['db-policy/sql-replaceable']);
  assert.deepEqual(rules(['NOT (', ')'], ['sql']), ['db-policy/sql-replaceable']);
  assert.deepEqual(rules(['', ''], ['sql']), ['db-policy/sql-replaceable']);
  assert.deepEqual(rules(['', ''], ['column']), ['db-policy/sql-replaceable']);
  assert.deepEqual(rules(['', ' LIKE ', ''], ['column', 'primitive']), ['db-policy/sql-replaceable']);
});

test('statements, unsupported functions, bare identifiers, tokens', () => {
  assert.deepEqual(rules(['SELECT 1']), ['db-policy/sql-statement']);
  assert.deepEqual(rules(['select 1']), ['db-policy/sql-statement']);
  assert.deepEqual(rules(['json_each(', ')'], ['primitive']), ['db-policy/sql-unsupported-function']);
  assert.deepEqual(rules(['changes() = 1']), ['db-policy/sql-unsupported-function']);
  assert.deepEqual(rules(['load_extension(', ')'], ['primitive']), ['db-policy/sql-unsupported-function']);
  assert.deepEqual(rules(['coalesce(banned, 0)']), ['db-policy/sql-bare-identifier']);
  assert.deepEqual(rules(['coalesce(', ', 0) AS x'], ['column']), ['db-policy/sql-bare-identifier', 'db-policy/sql-statement']);
  assert.deepEqual(rules(['coalesce(', ', 0);'], ['column']), ['db-policy/sql-forbidden-token']);
  assert.deepEqual(rules(['coalesce(', ', ?)'], ['column']), ['db-policy/sql-forbidden-token']);
  assert.deepEqual(rules(["coalesce(", ", 'x)"], ['column']), ['db-policy/sql-forbidden-token']);
  assert.deepEqual(rules(['coalesce(', ' /* x */, 0)'], ['column']), ['db-policy/sql-bare-identifier', 'db-policy/sql-forbidden-token']);
});

test('quoted text is data, not syntax', () => {
  assert.equal(classifySqlTemplate(["coalesce(", ", 'SELECT; DROP -- x')"], ['column']).form, 'E');
  assert.equal(classifySqlTemplate(["coalesce(", ", 'it''s')"], ['column']).form, 'E');
});

test("DB clock: 'now' rejected except in schema files", () => {
  assert.deepEqual(rules(["julianday('now')"]), ['db-policy/sql-db-clock']);
  assert.deepEqual(rules(["strftime('%s', 'NOW')"]), ['db-policy/sql-db-clock']);
  assert.equal(classifySqlTemplate(["(strftime('%Y-%m-%dT%H:%M:%fZ','now'))"], [], { allowDbClock: true }).form, 'E');
});

test('interpolation kinds: other and unresolved are rejected', () => {
  assert.deepEqual(rules(['coalesce(', ', 0)'], ['other']), ['db-policy/sql-interpolation']);
  assert.deepEqual(rules(['coalesce(', ', 0)'], ['unresolved']), ['db-policy/unresolved']);
});
