// The db-policy ESLint rules on the fixture app tests/fixtures/db-policy/app (E29-02 acceptance tests AT01-AT03 and
// the test plan's edge, failure, security and determinism cases). Each negative line of the fixture carries
// `// expect: <ruleId> …`; the findings must equal the markers exactly (no false positive, no false negative).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, test } from 'vitest';
import { analyzeFile, isOutOfScope } from '../src/policy/analyze.ts';
import { RULE_NAMES } from '../src/index.ts';
import { APP, keyOf, lint, markers, TODAY, type Message } from './helpers.ts';

const registry = JSON.parse(readFileSync(join(APP, 'db-policy-exceptions.json'), 'utf8')) as unknown;
const ADAPTERS = 'packages/modules/users/adapters';

let run: { messages: Message[]; files: string[] };
beforeAll(async () => {
  run = await lint({ policy: { registry, today: TODAY }, noInlineConfig: true });
});

describe('fixture app (registry, noInlineConfig)', () => {
  test('findings equal the expect markers exactly, each with a db-policy ruleId and a source position', () => {
    assert.deepEqual(run.messages.filter((m) => m.fatal), [], 'no parsing error');
    const got = new Set(run.messages.map(keyOf));
    const want = markers(APP, 'expect');
    assert.deepEqual([...got].filter((x) => !want.has(x)).sort(), [], 'unexpected findings');
    assert.deepEqual([...want].filter((x) => !got.has(x)).sort(), [], 'missed findings');
    for (const m of run.messages) {
      assert.match(m.ruleId ?? '', /^db-policy\/[a-z0-9-]+$/);
      assert.ok(m.line >= 1 && m.column >= 1 && (m.endLine ?? 0) >= m.line, `${keyOf(m)} has a range`);
    }
  });

  // E29-02-AT01: forbidden APIs called directly (more than 8 kinds), each reported as an error with ruleId and position
  test.each([
    ['D1 prepare', 'neg-forbidden-api.ts', 8, 'db-policy/d1-binding-access', 'D1.prepare'],
    ['D1 exec', 'neg-forbidden-api.ts', 9, 'db-policy/d1-binding-access', 'D1.exec'],
    ['D1 batch', 'neg-forbidden-api.ts', 10, 'db-policy/d1-binding-access', 'D1.batch'],
    ['db.transaction', 'neg-forbidden-api.ts', 11, 'db-policy/db-forbidden-member', 'db.transaction'],
    ['db.run', 'neg-forbidden-api.ts', 12, 'db-policy/db-forbidden-member', 'db.run'],
    ['db.all', 'neg-forbidden-api.ts', 13, 'db-policy/db-forbidden-member', 'db.all'],
    ['db.get', 'neg-forbidden-api.ts', 14, 'db-policy/db-forbidden-member', 'db.get'],
    ['db.values', 'neg-forbidden-api.ts', 15, 'db-policy/db-forbidden-member', 'db.values'],
    ['db.$client', 'neg-forbidden-api.ts', 16, 'db-policy/db-forbidden-member', 'db.$client'],
    ['sql.raw', 'neg-forbidden-api.ts', 18, 'db-policy/sql-helper', 'sql.raw'],
    ['sql.identifier', 'neg-forbidden-api.ts', 19, 'db-policy/sql-helper', 'sql.identifier'],
    ['sql tag statement', 'neg-evasion.ts', 9, 'db-policy/sql-statement', 'keyword:SELECT'],
    ['.getSQL()', 'neg-sql-forms.ts', 32, 'db-policy/sql-helper', '.getSQL()'],
    ['node:sqlite via getBuiltinModule', 'neg-loaders.ts', 8, 'db-policy/driver-import', 'node:sqlite'],
  ])('AT01 %s is an error with ruleId and position', (_kind, file, line, ruleId, api) => {
    const hit = run.messages.find((m) => m.file === `${ADAPTERS}/${file}` && m.line === line && m.ruleId === ruleId && m.message.includes(`[api: ${api}]`));
    assert.ok(hit, `${file}:${line} ${ruleId} ${api}`);
    assert.ok(hit.column >= 1);
  });

  // E29-02-AT02: alias, re-export, renamed import, namespace, computed access, wrapper, destructuring, type erasure
  test('AT02 evasions are detected (neg-evasion.ts: every line with a marker)', () => {
    const want = [...markers(APP, 'expect')].filter((k) => k.startsWith(`${ADAPTERS}/neg-evasion.ts:`));
    assert.ok(want.length >= 20);
    const got = new Set(run.messages.map(keyOf));
    assert.deepEqual(want.filter((k) => !got.has(k)), []);
  });

  test('AT02 the documented limits are really not detected (limits.ts) and are listed in the README', () => {
    const src = readFileSync(join(APP, ADAPTERS, 'limits.ts'), 'utf8').split('\n');
    const limitLines = src.flatMap((l, i) => (l.includes('// limit:') ? [i + 1] : []));
    assert.equal(limitLines.length, 9);
    assert.deepEqual(run.messages.filter((m) => m.file === `${ADAPTERS}/limits.ts`), []);
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    for (const phrase of ['tests/fixtures/db-policy/app/packages/modules/users/adapters/limits.ts', 'Function', 'getBuiltinModule', 'eslint-disable']) {
      assert.ok(readme.includes(phrase), `README limits mention ${phrase}`);
    }
  });

  // E29-02-AT03: Drizzle query builder only (with the allowed sql forms E and K)
  test('AT03 positive files have no finding', () => {
    for (const f of [`${ADAPTERS}/user-repository.ts`, `${ADAPTERS}/schema.ts`, `${ADAPTERS}/reexport.ts`, 'apps/api/src/composition.ts', 'apps/api/src/bindings.ts']) {
      assert.ok(run.files.includes(f), `${f} was linted`);
      assert.deepEqual(run.messages.filter((m) => m.file === f), [], f);
    }
  });

  test('the registered exception (EX-0001, node:sqlite backup) waives exactly its finding', () => {
    assert.deepEqual(run.messages.filter((m) => m.file === 'packages/platform/db/sqlite-backup.ts'), []);
    const excepted = markers(APP, 'expect-excepted');
    assert.deepEqual([...excepted], ['packages/platform/db/sqlite-backup.ts:3:db-policy/driver-import']);
  });

  test('every rule of the plugin is exercised by the fixture', () => {
    const seen = new Set(run.messages.map((m) => m.ruleId));
    assert.deepEqual(RULE_NAMES.filter((r) => !seen.has(`db-policy/${r}`)), []);
  });

  // Edge: generated migration SQL, declarations and dependency internals are not checked (ADR-019 D-1)
  test('edge: migration SQL is not linted and *.d.ts files have no finding', () => {
    assert.ok(!run.files.some((f) => !f.endsWith('.ts') || f.startsWith('migrations/') || f.includes('node_modules/')), run.files.join(', '));
    assert.deepEqual(run.messages.filter((m) => m.file.endsWith('.d.ts')), []);
  });

  test('edge: declarations and node_modules (Drizzle internals) are out of scope of the analysis', () => {
    const configFile = ts.readConfigFile(join(APP, 'tsconfig.json'), (f) => ts.sys.readFile(f));
    const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, APP);
    const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
    const internals = program.getSourceFiles().filter((sf) => sf.fileName.includes('/node_modules/drizzle-orm/'));
    assert.ok(internals.length > 10, 'drizzle-orm is part of the program');
    for (const sf of program.getSourceFiles().filter((s) => isOutOfScope(s))) assert.deepEqual(analyzeFile(program, sf, 'persistence'), [], sf.fileName);
    assert.ok(internals.every((sf) => isOutOfScope(sf)));
    const repo = program.getSourceFiles().find((sf) => sf.fileName.endsWith('/adapters/neg-forbidden-api.ts'));
    assert.ok(repo && !isOutOfScope(repo) && analyzeFile(program, repo, 'persistence').length > 0);
  });

  // Security: no canary from string contents and no absolute path in what the rules print
  test('security: messages carry no string contents (canary) and no absolute path', () => {
    const text = JSON.stringify(run.messages);
    assert.ok(run.messages.some((m) => m.file.endsWith('neg-canary.ts')), 'the canary fixture produced findings');
    assert.ok(!text.includes('kata-canary-e29-02'), 'canary leaked');
    assert.ok(!text.includes(APP), 'absolute path leaked');
  });
});

describe('runs that change the configuration', () => {
  test('without the registry, the node:sqlite backup is a violation', async () => {
    const r = await lint({ patterns: ['packages/platform/db/sqlite-backup.ts'] });
    assert.deepEqual(r.messages.map(keyOf), ['packages/platform/db/sqlite-backup.ts:3:db-policy/driver-import']);
  });

  test('an expired entry or a missing date waives nothing', async () => {
    for (const policy of [{ registry, today: '2027-06-02' }, { registry }]) {
      const r = await lint({ patterns: ['packages/platform/db/sqlite-backup.ts'], policy });
      assert.deepEqual(r.messages.map(keyOf), ['packages/platform/db/sqlite-backup.ts:3:db-policy/driver-import']);
    }
  });

  test('without noInlineConfig an eslint-disable comment hides a finding (documented limit)', async () => {
    const r = await lint({ patterns: [`${ADAPTERS}/neg-disable.ts`] });
    assert.deepEqual(r.messages, []);
    const strict = await lint({ patterns: [`${ADAPTERS}/neg-disable.ts`], noInlineConfig: true });
    assert.deepEqual(strict.messages.map(keyOf), [`${ADAPTERS}/neg-disable.ts:7:db-policy/db-forbidden-member`]);
  });

  // Failure: a file without type information is reported as unresolved, never as a pass
  test('failure: a file without type information is unresolved', async () => {
    const r = await lint({ patterns: [`${ADAPTERS}/user-repository.ts`], parserOptions: {} });
    assert.deepEqual(r.messages.map((m) => `${keyOf(m)}`), [`${ADAPTERS}/user-repository.ts:1:db-policy/unresolved`]);
    assert.match(r.messages[0]?.message ?? '', /no type information/);
  });

  test('the layer decides: the same sql fragment is sql-layer outside persistence code', async () => {
    const r = await lint({ patterns: [`${ADAPTERS}/user-repository.ts`], policy: { persistence: { files: ['none/**'] }, schema: { files: ['none/**'] } } });
    assert.ok(r.messages.length > 0);
    assert.ok(r.messages.every((m) => m.ruleId === 'db-policy/sql-layer'));
  });

  // typescript-eslint, in one single run (CI, the ESLint CLI), re-parses a file it has seen as an isolated program
  // without module resolution (meant for --fix cycles). The rules must not pass such a file.
  test('failure: an isolated re-parse in a single run is unresolved, not a pass', async () => {
    const before = process.env['TSESTREE_SINGLE_RUN'];
    process.env['TSESTREE_SINGLE_RUN'] = 'true';
    try {
      const opts = { patterns: [`${ADAPTERS}/neg-forbidden-api.ts`], parserOptions: { project: './tsconfig.json', tsconfigRootDir: APP } };
      const first = await lint(opts);
      assert.ok(first.messages.some((m) => m.ruleId === 'db-policy/db-forbidden-member'), 'first parse uses the project');
      const second = await lint(opts);
      assert.deepEqual(second.messages.map(keyOf), [`${ADAPTERS}/neg-forbidden-api.ts:1:db-policy/unresolved`]);
      assert.match(second.messages[0]?.message ?? '', /isolated TypeScript program/);
    } finally {
      if (before === undefined) delete process.env['TSESTREE_SINGLE_RUN'];
      else process.env['TSESTREE_SINGLE_RUN'] = before;
    }
  });

  test('determinism: the same input gives the same findings', async () => {
    const again = await lint({ policy: { registry, today: TODAY }, noInlineConfig: true });
    assert.deepEqual(again, run);
  });
});
