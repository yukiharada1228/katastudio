// ADR-019 D-3 sql tag forms (pure function). Ported from the E29-07 prototype tests (spikes/e29-07/test/sql-form.test.ts).
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { classifySqlTemplate } from '../src/policy/sql-form.ts';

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
  assert.deepEqual(rules(['', ' = ', ''], ['column', 'primitive']), ['sql-replaceable']);
  assert.deepEqual(rules(['', ' IS NULL'], ['column']), ['sql-replaceable']);
  assert.deepEqual(rules(['NOT (', ')'], ['sql']), ['sql-replaceable']);
  assert.deepEqual(rules(['', ''], ['sql']), ['sql-replaceable']);
  assert.deepEqual(rules(['', ''], ['column']), ['sql-replaceable']);
  assert.deepEqual(rules(['', ' LIKE ', ''], ['column', 'primitive']), ['sql-replaceable']);
});

test('statements, unsupported functions, bare identifiers, tokens', () => {
  assert.deepEqual(rules(['SELECT 1']), ['sql-statement']);
  assert.deepEqual(rules(['select 1']), ['sql-statement']);
  assert.deepEqual(rules(['json_each(', ')'], ['primitive']), ['sql-unsupported-function']);
  assert.deepEqual(rules(['changes() = 1']), ['sql-unsupported-function']);
  assert.deepEqual(rules(['load_extension(', ')'], ['primitive']), ['sql-unsupported-function']);
  assert.deepEqual(rules(['coalesce(banned, 0)']), ['sql-bare-identifier']);
  assert.deepEqual(rules(['coalesce(', ', 0) AS x'], ['column']), ['sql-bare-identifier', 'sql-statement']);
  assert.deepEqual(rules(['coalesce(', ', 0);'], ['column']), ['sql-forbidden-token']);
  assert.deepEqual(rules(['coalesce(', ', ?)'], ['column']), ['sql-forbidden-token']);
  assert.deepEqual(rules(["coalesce(", ", 'x)"], ['column']), ['sql-forbidden-token']);
  assert.deepEqual(rules(['coalesce(', ' /* x */, 0)'], ['column']), ['sql-bare-identifier', 'sql-forbidden-token']);
});

test('quoted text is data, not syntax', () => {
  assert.equal(classifySqlTemplate(["coalesce(", ", 'SELECT; DROP -- x')"], ['column']).form, 'E');
  assert.equal(classifySqlTemplate(["coalesce(", ", 'it''s')"], ['column']).form, 'E');
});

test("DB clock: 'now' rejected except in schema files", () => {
  assert.deepEqual(rules(["julianday('now')"]), ['sql-db-clock']);
  assert.deepEqual(rules(["strftime('%s', 'NOW')"]), ['sql-db-clock']);
  assert.equal(classifySqlTemplate(["(strftime('%Y-%m-%dT%H:%M:%fZ','now'))"], [], { allowDbClock: true }).form, 'E');
});

test('interpolation kinds: other and unresolved are rejected', () => {
  assert.deepEqual(rules(['coalesce(', ', 0)'], ['other']), ['sql-interpolation']);
  assert.deepEqual(rules(['coalesce(', ', 0)'], ['unresolved']), ['unresolved']);
});

test('lexical rules apply to the cooked string; any backslash in the source is rejected', () => {
  // source `lower('\x27); DELETE FROM users; --')` is one string literal in the raw text, but Drizzle receives the cooked text
  const raw = [String.raw`lower('\x27); DELETE FROM users; --')`];
  const cooked = ["lower(''); DELETE FROM users; --')"];
  const r = classifySqlTemplate(cooked, [], { rawParts: raw });
  assert.equal(r.form, null);
  assert.ok(r.issues.some((i) => i.ruleId === 'sql-forbidden-token' && i.api === 'token:\\'));
  assert.ok(r.issues.some((i) => i.ruleId === 'sql-statement'));
  // a harmless escape is still rejected: the source must equal what is evaluated
  assert.deepEqual(rules(["lower('A')"], [], { rawParts: [String.raw`lower('\u0041')`] }), ['sql-forbidden-token']);
  // invalid escape in a tagged template: the cooked part is undefined
  assert.deepEqual(rules([undefined as unknown as string], [], { rawParts: [String.raw`\unicode`] }), ['sql-forbidden-token']);
});
