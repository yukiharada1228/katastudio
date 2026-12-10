/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return -- tests mutate untyped JSON on purpose to build invalid rules */
// architecture/rules.json schema (E10-03, ADR-006, ADR-041). AT01/AT02 and the Test Plan cases.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEPENDENCY_EDGE_KINDS,
  RULE_CATALOG,
  RULE_GROUPS,
  RULE_IDS,
  RULE_ID_FORMAT,
  RULES_VERSION,
  CODE_FILE_EXTENSIONS,
  checkDeclaredLayer,
  classifyEdgeTarget,
  classifyFile,
  compilePattern,
  effectivePolicy,
  isTypeOnlyEdge,
  patternProblem,
  ruleGroup,
  validateRules,
  type ArchitectureRules,
  type RulesException,
  type RulesIssueCode,
} from '../src/index.ts';

const REPO = join(import.meta.dirname, '../../..');
const STARTER_RULES = join(REPO, 'packages/starter/architecture/rules.json');
const TODAY = '2026-12-10';
const starterJson = (): Record<string, any> => JSON.parse(readFileSync(STARTER_RULES, 'utf8')) as Record<string, any>;
const starter = (): ArchitectureRules => {
  const r = validateRules(starterJson(), { today: TODAY });
  if (!r.ok) throw new Error(JSON.stringify(r.issues, null, 2));
  return r.rules;
};
const codes = (value: unknown, today = TODAY): RulesIssueCode[] => {
  const r = validateRules(value, { today });
  return r.ok ? [] : [...new Set(r.issues.map((i) => i.code))].sort();
};
const exception = (over: Partial<RulesException> = {}): RulesException => ({
  id: 'legacy-import',
  rule: 'arch/dep/domain-pure',
  from: 'packages/modules/booking/domain/booking.ts',
  to: 'packages/platform/db.ts',
  reason: 'migration from the VideoQ layout, removed in the next release',
  approvedBy: 'project owner',
  expires: '2027-01-31',
  ...over,
});

describe('rule IDs (ADR-041 (3))', () => {
  it('every ID is arch/<group>/<name> and the groups are the eight fixed ones', () => {
    expect(RULE_GROUPS).toEqual(['place', 'dep', 'ext', 'mod', 'pub', 'cycle', 'chain', 'unknown']);
    for (const id of RULE_IDS) expect(id).toMatch(RULE_ID_FORMAT);
    expect(new Set(RULE_IDS.map(ruleGroup))).toEqual(new Set(RULE_GROUPS));
  });
  it('contains exactly the IDs fixed by ADR-041 plus arch/ext/allowed-packages (named by ADR-006)', () => {
    expect([...RULE_IDS]).toEqual(
      [
        'arch/place/module-layout',
        'arch/place/composition-root',
        'arch/dep/domain-pure',
        'arch/dep/application-ports',
        'arch/dep/adapter-inward',
        'arch/dep/http-adapter-no-persistence',
        'arch/dep/web-type-only',
        'arch/ext/allowed-packages',
        'arch/mod/allowed-pairs',
        'arch/pub/index-only',
        'arch/pub/no-self-index',
        'arch/cycle/runtime',
        'arch/cycle/module',
        'arch/chain/procedure-direct-call',
        'arch/unknown/unclassified',
        'arch/unknown/unresolved',
      ].sort(),
    );
    expect(Object.keys(RULE_CATALOG)).toHaveLength(16);
  });
  it('the version tag is architecture-rules@1', () => {
    expect(RULES_VERSION).toBe('architecture-rules@1');
  });
});

describe('E10-03-AT01: a valid rules.json passes, the three negatives are refused with reasons', () => {
  it('normal: the starter rules.json is valid', () => {
    expect(validateRules(starterJson(), { today: TODAY })).toMatchObject({ ok: true });
  });
  it('a valid rules.json with an unexpired exception and a module pair passes', () => {
    const j = starterJson();
    j.exceptions = [exception()];
    j.modules.allowedPairs = [{ from: 'payment', to: 'booking' }];
    expect(codes(j)).toEqual([]);
  });
  it('unknown layer: a dependency to a layer that is not defined', () => {
    const j = starterJson();
    j.dependencies.find((d: any) => d.from === 'domain').runtime.push('infrastructure');
    const r = validateRules(j, { today: TODAY });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues).toEqual([
      { code: 'unknown-layer', path: ['dependencies', 1, 'runtime', 1], message: 'layer "infrastructure" is not defined in layers' },
    ]);
  });
  it('exception without an expiry date', () => {
    const j = starterJson();
    const e: Record<string, unknown> = { ...exception() };
    delete e['expires'];
    j.exceptions = [e];
    const r = validateRules(j, { today: TODAY });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues).toEqual([
      { code: 'exception-without-expiry', path: ['exceptions', 0, 'expires'], message: 'an exception must have an expiry date (expires: YYYY-MM-DD)' },
    ]);
  });
  it('exception with a null expiry date is also an exception without expiry', () => {
    const j = starterJson();
    j.exceptions = [{ ...exception(), expires: null }];
    expect(codes(j)).toEqual(['exception-without-expiry']);
  });
  it('duplicate ID: two exceptions with the same id', () => {
    const j = starterJson();
    j.exceptions = [exception(), exception({ from: 'packages/modules/booking/domain/other.ts' })];
    const r = validateRules(j, { today: TODAY });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues).toEqual([{ code: 'duplicate-id', path: ['exceptions', 1, 'id'], message: 'exception id legacy-import appears more than once' }]);
  });
  it('duplicate ID: two layers with the same name', () => {
    const j = starterJson();
    j.layers.push({ ...j.layers[0] });
    expect(codes(j)).toEqual(['duplicate-id']);
  });
});

describe('E10-03-AT02: expired exceptions fail', () => {
  it('an exception whose expiry date is before the validation date fails', () => {
    const j = starterJson();
    j.exceptions = [exception({ expires: '2026-12-09' })];
    const r = validateRules(j, { today: TODAY });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues).toEqual([
      { code: 'exception-expired', path: ['exceptions', 0, 'expires'], message: 'exception legacy-import expired on 2026-12-09 (validated on 2026-12-10)' },
    ]);
  });
  it('the expiry date itself is the last valid day', () => {
    const j = starterJson();
    j.exceptions = [exception({ expires: TODAY })];
    expect(codes(j)).toEqual([]);
    expect(codes(j, '2026-12-11')).toEqual(['exception-expired']);
  });
  it('a non-calendar date is refused', () => {
    const j = starterJson();
    j.exceptions = [exception({ expires: '2027-02-30' })];
    expect(codes(j)).toEqual(['schema']);
  });
});

describe('failure: a rules version other than the analyzer supports is an explicit error', () => {
  it.each(['architecture-rules@2', 'architecture-rules@0', '1'])('%s', (v) => {
    const j = starterJson();
    j.version = v;
    const r = validateRules(j, { today: TODAY });
    expect(r).toEqual({
      ok: false,
      issues: [
        {
          code: 'unsupported-rules-version',
          path: ['version'],
          message: `rules version ${JSON.stringify(v)} is not supported; this analyzer supports architecture-rules@1`,
        },
      ],
    });
  });
  it('a missing version is a schema error', () => {
    const j = starterJson();
    delete j.version;
    expect(codes(j)).toEqual(['schema']);
  });
});

describe('other negative cases', () => {
  const cases: { name: string; mutate: (j: Record<string, any>) => void; codes: RulesIssueCode[] }[] = [
    { name: 'unknown field', mutate: (j) => (j.allowAll = true), codes: ['unknown-field'] },
    { name: 'unknown rule id', mutate: (j) => (j.exceptions = [exception({ rule: 'arch/dep/anything' })]), codes: ['unknown-rule'] },
    { name: 'malformed rule id', mutate: (j) => (j.exceptions = [exception({ rule: 'dep/domain-pure' })]), codes: ['schema'] },
    { name: 'dependency entry with a rule of another group', mutate: (j) => (j.dependencies[0].rule = 'arch/ext/allowed-packages'), codes: ['wrong-rule-group'] },
    {
      name: 'exception for an unknown/* rule (unknown is never waived)',
      mutate: (j) => (j.exceptions = [exception({ rule: 'arch/unknown/unresolved', to: null })]),
      codes: ['non-waivable-rule'],
    },
    { name: 'layer without a dependency entry', mutate: (j) => (j.dependencies = j.dependencies.filter((d: any) => d.from !== 'web')), codes: ['missing-dependency-entry'] },
    { name: 'dependency entry for a composition root', mutate: (j) => j.dependencies.push({ from: 'composition', rule: 'arch/dep/adapter-inward', runtime: [] }), codes: ['duplicate-id'] },
    { name: 'the same layer at runtime and type-only', mutate: (j) => j.dependencies.find((d: any) => d.from === 'web').runtime.push('api-router'), codes: ['duplicate-id'] },
    { name: 'duplicate dependency entry', mutate: (j) => j.dependencies.push({ ...j.dependencies[1] }), codes: ['duplicate-id'] },
    { name: 'duplicate external package', mutate: (j) => j.externals[0].packages.push('drizzle-orm'), codes: ['duplicate-id'] },
    { name: 'duplicate module pair', mutate: (j) => (j.modules.allowedPairs = [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }]), codes: ['duplicate-id'] },
    { name: 'module pair to itself', mutate: (j) => (j.modules.allowedPairs = [{ from: 'a', to: 'a' }]), codes: ['invalid-pair'] },
    { name: 'unknown layer in compositionRoots', mutate: (j) => j.compositionRoots.push('main'), codes: ['unknown-layer'] },
    { name: 'public entry without {module}', mutate: (j) => (j.publicEntry.layers = ['shared']), codes: ['not-module-scoped'] },
    { name: 'pattern with ..', mutate: (j) => (j.layers[0].include = ['packages/../secret/**']), codes: ['invalid-pattern'] },
    { name: 'absolute pattern', mutate: (j) => (j.sources.include = ['/etc/**']), codes: ['invalid-pattern'] },
    { name: 'brace expansion', mutate: (j) => (j.sources.include = ['apps/*/src/**/*.{ts,tsx}']), codes: ['invalid-pattern'] },
    { name: 'partial ** segment', mutate: (j) => (j.layers[0].include = ['packages/shared**']), codes: ['invalid-pattern'] },
    { name: 'module root without {module}', mutate: (j) => (j.moduleRoots = ['packages/modules']), codes: ['invalid-pattern'] },
    { name: 'exception for a glob', mutate: (j) => (j.exceptions = [exception({ from: 'packages/**' })]), codes: ['invalid-path'] },
    { name: 'exception with an absolute path', mutate: (j) => (j.exceptions = [exception({ from: '/home/user/a.ts' })]), codes: ['invalid-path'] },
    { name: 'exception approver given as an e-mail address', mutate: (j) => (j.exceptions = [exception({ approvedBy: ['someone', 'example.com'].join('@') })]), codes: ['personal-data'] },
    { name: 'exception reason with markup', mutate: (j) => (j.exceptions = [exception({ reason: '<script>x</script>' })]), codes: ['schema'] },
    { name: 'exception without a reason', mutate: (j) => (j.exceptions = [exception({ reason: '' })]), codes: ['schema'] },
    { name: 'invalid external package', mutate: (j) => j.externals[0].packages.push('../evil'), codes: ['schema'] },
  ];
  it.each(cases)('$name', (c) => {
    const j = starterJson();
    c.mutate(j);
    expect(codes(j)).toEqual(c.codes);
  });
  it('JSON duplicate object keys can not hide a duplicate: every named list is an array', () => {
    // JSON.parse keeps the last of two equal keys, so a record keyed by layer name could silently drop an entry.
    const shape = starterJson();
    for (const k of ['layers', 'dependencies', 'externals', 'exceptions']) expect(Array.isArray(shape[k])).toBe(true);
  });
  it('issues are reported in a deterministic order', () => {
    const j = starterJson();
    j.dependencies[3].runtime.push('zzz');
    j.dependencies[0].runtime.push('yyy');
    const a = validateRules(j, { today: TODAY });
    const b = validateRules(JSON.parse(JSON.stringify(j)), { today: TODAY });
    expect(a).toEqual(b);
    if (!a.ok) expect(a.issues.map((i) => i.path[1])).toEqual([0, 3]);
  });
});

describe('patterns', () => {
  it.each([
    ['packages/shared/**', 'packages/shared/result.ts', true],
    ['packages/shared/**', 'packages/shared/a/b/c.ts', true],
    ['packages/shared/**', 'packages/shared-x/a.ts', false],
    ['**/*.test.ts', 'a.test.ts', true],
    ['**/*.test.ts', 'packages/m/x.test.ts', true],
    ['**/*.test.ts', 'packages/m/x.test.tsx', false],
    ['apps/*/src/**/*.ts', 'apps/api/src/index.ts', true],
    ['apps/*/src/**/*.ts', 'apps/api/src/a/b.ts', true],
    ['apps/*/src/**/*.ts', 'apps/api/x/src/a.ts', false],
    ['packages/modules/{module}/index.ts', 'packages/modules/booking/index.ts', true],
    ['packages/modules/{module}/index.ts', 'packages/modules/Booking/index.ts', false],
    ['packages/modules/{module}/index.ts', 'packages/modules/a/b/index.ts', false],
    ['a.b/c+d.ts', 'a.b/c+d.ts', true],
    ['a.b/c+d.ts', 'aXb/c+d.ts', false],
  ])('%s ~ %s = %s', (p, path, expected) => {
    expect(patternProblem(p)).toBeNull();
    expect(compilePattern(p).test(path)).toBe(expected);
  });
});

describe('classification of the starter layout (ADR-041 (1))', () => {
  const r = starter();
  it.each([
    ['packages/shared/result.ts', 'shared', null],
    ['packages/platform/trpc.ts', 'platform', null],
    ['packages/modules/booking/domain/booking.ts', 'domain', 'booking'],
    ['packages/modules/booking/application/create-booking.ts', 'application', 'booking'],
    ['packages/modules/booking/application/ports.ts', 'application', 'booking'],
    ['packages/modules/booking/contracts.ts', 'contracts', 'booking'],
    ['packages/modules/booking/adapters/router.ts', 'http-adapter', 'booking'],
    ['packages/modules/booking/adapters/drizzle-booking-repository.ts', 'adapter', 'booking'],
    ['packages/modules/booking/adapters/schema.ts', 'adapter', 'booking'],
    ['packages/modules/booking/index.ts', 'module-public', 'booking'],
    ['packages/modules/online-payment/index.ts', 'module-public', 'online-payment'],
    ['apps/api/src/router.ts', 'api-router', null],
    ['apps/api/src/composition.ts', 'composition', null],
    ['apps/api/src/db-schema.ts', 'db-schema', null],
    ['apps/api/src/index.ts', 'app-api', null],
    ['apps/web/src/pages/bookings.tsx', 'web', null],
  ])('%s -> %s', (path, layer, module) => {
    expect(classifyFile(r, path)).toEqual({ status: 'classified', layer, module });
  });
  it('tests and files outside sources are out of scope', () => {
    for (const p of ['packages/modules/booking/domain/booking.test.ts', 'apps/api/test/a.ts', 'drizzle.config.ts', 'apps/api/wrangler.jsonc'])
      expect(classifyFile(r, p)).toEqual({ status: 'out-of-scope' });
  });
  it('a stray file inside a module is a placement error, elsewhere it is unclassified', () => {
    expect(classifyFile(r, 'packages/modules/booking/helpers.ts')).toEqual({ status: 'unclassified', rule: 'arch/place/module-layout' });
    expect(classifyFile(r, 'packages/ui/button.tsx')).toEqual({ status: 'unclassified', rule: 'arch/unknown/unclassified' });
    expect(classifyFile(r, 'apps/python/src/x.ts')).toEqual({ status: 'unclassified', rule: 'arch/unknown/unclassified' });
  });
  it('edge: a file that two layers match is refused as ambiguous, whatever the order of layers', () => {
    const j = starterJson();
    j.layers.push({ name: 'repositories', include: ['packages/modules/{module}/adapters/*-repository.ts'] });
    j.dependencies.push({ from: 'repositories', rule: 'arch/dep/adapter-inward', runtime: [] });
    const v = validateRules(j, { today: TODAY });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const expected = {
      status: 'ambiguous',
      rule: 'arch/unknown/unclassified',
      candidates: [
        { layer: 'adapter', module: 'booking' },
        { layer: 'repositories', module: 'booking' },
      ],
    };
    expect(classifyFile(v.rules, 'packages/modules/booking/adapters/drizzle-booking-repository.ts')).toEqual(expected);
    const reversed = { ...v.rules, layers: [...v.rules.layers].reverse() };
    const c = classifyFile(reversed, 'packages/modules/booking/adapters/drizzle-booking-repository.ts');
    expect(c.status).toBe('ambiguous');
  });
  it('a module manifest declaration must agree with rules.json', () => {
    expect(checkDeclaredLayer(r, 'packages/modules/booking/adapters/schema.ts', 'adapter')).toBeNull();
    expect(checkDeclaredLayer(r, 'packages/modules/booking/adapters/schema.ts', 'domain')).toMatch(/classifies it as adapter/);
    expect(checkDeclaredLayer(r, 'packages/modules/booking/x.ts', 'domain')).toMatch(/arch\/place\/module-layout/);
    expect(checkDeclaredLayer(r, 'README.md', 'domain')).toMatch(/outside sources/);
  });
  it('security: paths that are not normalized are refused, never classified (".." can not borrow a layer)', () => {
    for (const p of [
      'packages/shared/../modules/m/adapters/db.ts',
      'apps/web/src/../../api/src/composition.ts',
      './packages/shared/result.ts',
      '/packages/shared/result.ts',
      'packages\\shared\\result.ts',
      'packages//shared/result.ts',
      'C:/packages/shared/result.ts',
    ]) {
      expect(classifyFile(r, p), p).toMatchObject({ status: 'invalid-path', rule: 'arch/unknown/unclassified' });
      expect(classifyEdgeTarget(r, p).status, p).toBe('invalid-path');
      expect(checkDeclaredLayer(r, p, 'shared'), p).toMatch(/not a normalized project-relative path/);
    }
  });
  it('code files of every JS/TS extension are in scope; tests are excluded only at fixed places', () => {
    for (const ext of CODE_FILE_EXTENSIONS)
      expect(classifyFile(r, `packages/modules/m/domain/helper${ext}`), ext).toEqual({ status: 'classified', layer: 'domain', module: 'm' });
    // a directory named test inside a layer is not a test root: it is classified with its layer
    expect(classifyFile(r, 'packages/modules/m/domain/test/leak.ts')).toEqual({ status: 'classified', layer: 'domain', module: 'm' });
    for (const p of ['packages/modules/m/test/booking.ts', 'packages/shared/test/a.ts', 'packages/platform/test/a.ts', 'packages/modules/m/domain/x.test.ts'])
      expect(classifyFile(r, p), p).toEqual({ status: 'out-of-scope' });
  });
  it('a code file under a module root can not leave the rules through a narrow include', () => {
    const narrow = { ...r, sources: { ...r.sources, include: ['packages/**/*.ts'] } };
    expect(classifyFile(narrow, 'packages/modules/m/domain/helper.mjs')).toEqual({ status: 'unclassified', rule: 'arch/place/module-layout' });
    expect(classifyFile(narrow, 'packages/modules/m/domain/notes.md')).toEqual({ status: 'out-of-scope' });
  });
  it('an import from a file in scope into a code file outside sources fails (no silent pass through excluded files)', () => {
    for (const p of [
      'packages/modules/m/domain/x.test.ts',
      'packages/modules/m/test/fixture.ts',
      'packages/modules/m/node_modules/drizzle-orm/index.js',
      'tools/leak.mjs',
    ])
      expect(classifyEdgeTarget(r, p), p).toEqual({ status: 'outside-sources', rule: 'arch/unknown/unclassified' });
    expect(classifyEdgeTarget(r, 'apps/web/src/styles.css')).toEqual({ status: 'out-of-scope' });
    expect(classifyEdgeTarget(r, 'packages/shared/result.ts')).toEqual({ status: 'classified', layer: 'shared', module: null });
  });
});

describe('edge semantics for the analyzer (from the corrected E10-01 extractor)', () => {
  it('only clause-level type and type positions are type-only', () => {
    const table = Object.fromEntries(DEPENDENCY_EDGE_KINDS.map((k) => [k, [isTypeOnlyEdge(k, false), isTypeOnlyEdge(k, true)]]));
    expect(table).toEqual({
      import: [false, true], // `import { type X }` (inline modifier only) is passed as clauseTypeOnly=false
      reexport: [false, true],
      dynamic: [false, false],
      require: [false, true],
      'import-type': [true, true],
      'jsdoc-import': [true, true],
      reference: [true, true],
    });
  });
});

describe('fixed policy and project rules (managed result only tightens)', () => {
  const fixed = starter();
  const approvals = { exceptions: [] as RulesException[], modulePairs: [] as { from: string; to: string }[] };
  it('the starter file against itself changes nothing', () => {
    expect(effectivePolicy(fixed, fixed, approvals)).toEqual({ rules: fixed, ignored: [] });
  });
  it('relaxations in the project file are ignored and reported', () => {
    const p = starterJson();
    p.dependencies.find((d: any) => d.from === 'domain').runtime.push('adapter');
    p.dependencies.find((d: any) => d.from === 'web').runtime.push('api-router');
    p.dependencies.find((d: any) => d.from === 'web').typeOnly = [];
    p.externals.find((e: any) => e.from === 'adapter').packages.push('pg');
    p.externals.push({ from: 'domain', packages: ['hono'] });
    p.sources.exclude.push('packages/modules/**');
    p.layers.push({ name: 'anything', include: ['**'] });
    p.dependencies.push({ from: 'anything', rule: 'arch/dep/adapter-inward', runtime: [] });
    p.compositionRoots.push('domain');
    p.dependencies = p.dependencies.filter((d: any) => d.from !== 'domain');
    p.exceptions = [exception()];
    p.modules.allowedPairs = [{ from: 'payment', to: 'booking' }];
    const v = validateRules(p, { today: TODAY });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const e = effectivePolicy(fixed, v.rules, approvals);
    expect(e.rules.layers).toEqual(fixed.layers);
    expect(e.rules.sources.exclude).toEqual(fixed.sources.exclude);
    expect(e.rules.compositionRoots).toEqual(['composition']);
    expect(e.rules.dependencies.find((d) => d.from === 'domain')!.runtime).toEqual(['shared']);
    expect(e.rules.dependencies.find((d) => d.from === 'web')).toEqual({ from: 'web', rule: 'arch/dep/web-type-only', runtime: [], typeOnly: ['api-router'] });
    expect(e.rules.externals.find((x) => x.from === 'adapter')!.packages).toEqual(['drizzle-orm']);
    expect(e.rules.externals.some((x) => x.from === 'domain')).toBe(false);
    expect(e.rules.exceptions).toEqual([]);
    expect(e.rules.modules.allowedPairs).toEqual([]);
    expect(e.ignored.map((i) => i.path.join('.'))).toEqual([
      'layers',
      'sources.exclude',
      'compositionRoots',
      'dependencies.web',
      'externals.adapter',
      'externals.domain',
      'modules.allowedPairs.payment->booking',
      'exceptions.legacy-import',
    ]);
    expect(validateRules(e.rules, { today: TODAY }).ok).toBe(true);
  });
  it('tightening in the project file applies', () => {
    const p = starterJson();
    p.dependencies.find((d: any) => d.from === 'adapter').runtime = ['domain', 'shared'];
    p.externals.find((e: any) => e.from === 'web').packages = ['react'];
    const v = validateRules(p, { today: TODAY });
    if (!v.ok) throw new Error('invalid');
    const e = effectivePolicy(fixed, v.rules, approvals);
    expect(e.ignored).toEqual([]);
    expect(e.rules.dependencies.find((d) => d.from === 'adapter')!.runtime).toEqual(['domain', 'shared']);
    expect(e.rules.externals.find((x) => x.from === 'web')!.packages).toEqual(['react']);
  });
  it('module pairs and exceptions apply only with an identical approval record', () => {
    const p = starterJson();
    p.exceptions = [exception()];
    p.modules.allowedPairs = [{ from: 'payment', to: 'booking' }];
    const v = validateRules(p, { today: TODAY });
    if (!v.ok) throw new Error('invalid');
    const ok = effectivePolicy(fixed, v.rules, { exceptions: [exception()], modulePairs: [{ from: 'payment', to: 'booking' }] });
    expect(ok.rules.exceptions).toEqual([exception()]);
    expect(ok.rules.modules.allowedPairs).toEqual([{ from: 'payment', to: 'booking' }]);
    // the project extended the expiry date after approval: not the approved exception
    const changed = effectivePolicy(fixed, { ...v.rules, exceptions: [exception({ expires: '2099-12-31' })] }, { exceptions: [exception()], modulePairs: [] });
    expect(changed.rules.exceptions).toEqual([]);
  });
});

describe('security: the starter rules carry no secrets, personal data or absolute paths', () => {
  it('rules.json', () => {
    const text = readFileSync(STARTER_RULES, 'utf8');
    expect(text).not.toMatch(/[^\s@"]+@[^\s@"]+\.[a-z]{2,}/i);
    expect(text).not.toMatch(/(?:\/Users\/|\/home\/|[A-Z]:\\)/);
    expect(text).not.toMatch(/(?:sk-ant-|ANTHROPIC_|ghp_|BEGIN [A-Z ]*PRIVATE KEY)/);
    expect(text).not.toMatch(/https?:\/\//);
  });
});
