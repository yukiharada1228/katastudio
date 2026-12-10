// E35-01 (ADR-027): the `kata generate` contract.
// AT01: applied on paper to the booking fixture (packages/starter/test/fixtures/booking), the four kinds give one
//       path table and one precondition list each, every path lands in the layer the starter's rules.json assigns.
// AT02: names with traversal, reserved names and case-only differences from an existing module are all refused.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  caseCollisions,
  CommandOutputSchema,
  GENERATE_KINDS,
  GENERATE_PRECONDITION_IDS,
  GENERATE_PRECONDITIONS,
  GENERATE_RULES,
  generateFilePlan,
  generateIdentifiers,
  GenerateOutputSchema,
  parseGenerateTarget,
  preconditionsFor,
  RULE_ID_PATTERN,
  validate,
  type GenerateKind,
  type GenerateTarget,
} from '../src/contracts/index.ts';
import { CANARY, clone } from './helpers.ts';

const STARTER = new URL('../../starter/', import.meta.url);
const FIXTURE = new URL('test/fixtures/booking/', STARTER);
const inFixture = (p: string) => existsSync(new URL(p, FIXTURE));

function target(kind: GenerateKind, raw: string, existing: string[] = []): GenerateTarget {
  const r = parseGenerateTarget(kind, raw, existing);
  if (!r.ok) throw new Error(`refused ${raw}: ${r.problem}`);
  return r.target;
}

// ---- rules.json classification (a small glob reading of architecture-rules@1, enough for these fixed paths) ----
interface Layer {
  name: string;
  include: string[];
  exclude?: string[];
}
const rules = JSON.parse(readFileSync(new URL('architecture/rules.json', STARTER), 'utf8')) as {
  version: string;
  layers: Layer[];
  sources: { exclude: string[] };
};
const globRe = (g: string) =>
  new RegExp(
    `^${g
      .replace(/[.+^$()|[\]\\]/g, '\\$&')
      .replace(/\{module\}/g, '[^/]+')
      .replace(/\*\*/g, '@@')
      .replace(/\*/g, '[^/]*')
      .replace(/@@/g, '.*')}$`,
  );
const matches = (p: string, globs: string[] = []) => globs.some((g) => globRe(g).test(p));
function classify(p: string): string {
  if (matches(p, rules.sources.exclude)) return 'test';
  const hits = rules.layers.filter((l) => matches(p, l.include) && !matches(p, l.exclude)).map((l) => l.name);
  return hits.length === 1 ? hits[0]! : `ambiguous:${hits.join(',')}`;
}

const BOOKING_USE_CASES = ['create', 'cancel', 'get', 'update', 'delete', 'list'];
const bookingTargets: GenerateTarget[] = [
  target('domain', 'booking'),
  ...BOOKING_USE_CASES.map((a) => target('use-case', `booking/${a}`)),
  target('repository', 'booking'),
  target('router', 'booking'),
];

describe('AT01: booking fixture, on paper', () => {
  it('rules.json is the version the templates target', () => {
    expect(rules.version).toBe('architecture-rules@1');
  });

  it('the path table of each kind for booking', () => {
    const table = Object.fromEntries(
      GENERATE_KINDS.map((k) => [k, generateFilePlan(k === 'use-case' ? target(k, 'booking/cancel') : target(k, 'booking')).map((f) => `${f.mode} ${f.layer} ${f.path}`)]),
    );
    expect(table).toEqual({
      domain: [
        'create domain packages/modules/booking/domain/booking.ts',
        'create module-public packages/modules/booking/index.ts',
        'create test packages/modules/booking/test/domain.unit.test.ts',
      ],
      'use-case': [
        'create application packages/modules/booking/application/cancel-booking.ts',
        'create-or-insert application packages/modules/booking/application/ports.ts',
        'create test packages/modules/booking/test/cancel-booking.unit.test.ts',
      ],
      repository: [
        'create-or-insert application packages/modules/booking/application/ports.ts',
        'create adapter packages/modules/booking/adapters/drizzle-booking-repository.ts',
        'create adapter packages/modules/booking/adapters/in-memory-booking-repository.ts',
        'create test packages/modules/booking/test/booking-repository.test.ts',
        'insert module-public packages/modules/booking/index.ts',
        'insert composition apps/api/src/composition.ts',
      ],
      router: [
        'create-or-insert contracts packages/modules/booking/contracts.ts',
        'create http-adapter packages/modules/booking/adapters/router.ts',
        'insert module-public packages/modules/booking/index.ts',
        'insert api-router apps/api/src/router.ts',
        'insert composition apps/api/src/composition.ts',
        'create test packages/modules/booking/test/router.test.ts',
      ],
    });
  });

  it.each(bookingTargets.flatMap((t) => generateFilePlan(t).map((f) => [`${t.kind} ${t.action ?? ''}`, f.path, f.layer] as const)))(
    '%s: %s is classified as %s by rules.json',
    (_k, path, layer) => {
      expect(classify(path)).toBe(layer);
    },
  );

  it('every planned path either exists in the fixture or is one of the recorded differences', () => {
    const all = [...new Set(bookingTargets.flatMap((t) => generateFilePlan(t).map((f) => f.path)))].sort();
    const missing = all.filter((p) => !inFixture(p));
    // ADR-027 records these differences: the fixture is hand-written (one test for all use-cases, `list-bookings`
    // in the plural, no router test) and the generator does not pluralize.
    expect(missing).toEqual([
      'packages/modules/booking/application/list-booking.ts',
      'packages/modules/booking/test/cancel-booking.unit.test.ts',
      'packages/modules/booking/test/create-booking.unit.test.ts',
      'packages/modules/booking/test/delete-booking.unit.test.ts',
      'packages/modules/booking/test/get-booking.unit.test.ts',
      'packages/modules/booking/test/list-booking.unit.test.ts',
      'packages/modules/booking/test/router.test.ts',
      'packages/modules/booking/test/update-booking.unit.test.ts',
    ]);
  });

  it('identifiers match the names the fixture exports', () => {
    const read = (p: string) => readFileSync(new URL(p, FIXTURE), 'utf8');
    const id = generateIdentifiers(target('router', 'booking'));
    expect(read('packages/modules/booking/adapters/router.ts')).toContain(`export function ${id.module}Router(deps: ${id.type}Deps)`);
    expect(read('packages/modules/booking/application/ports.ts')).toMatch(new RegExp(`export interface ${id.type}Deps\\b`));
    expect(read('packages/modules/booking/application/ports.ts')).toMatch(new RegExp(`export interface ${id.type}Repository\\b`));
    expect(read('packages/modules/booking/adapters/drizzle-booking-repository.ts')).toContain(`createDrizzle${id.type}Repository`);
    expect(read('apps/api/src/router.ts')).toContain(`${id.module}: ${id.module}Router(deps.${id.module})`);
    for (const a of ['create', 'cancel', 'get', 'update', 'delete']) {
      const u = generateIdentifiers(target('use-case', `booking/${a}`));
      expect(read(`packages/modules/booking/application/${u.useCaseFile}.ts`)).toContain(`export async function ${u.useCaseFunction}(`);
    }
  });

  it('is deterministic and unique', () => {
    for (const t of bookingTargets) {
      const a = generateFilePlan(t);
      expect(generateFilePlan(structuredClone(t))).toEqual(a);
      expect(new Set(a.map((f) => f.path)).size).toBe(a.length);
    }
    // A whole file is created by exactly one kind (inserts may share a file).
    const creators = new Map<string, Set<string>>();
    for (const t of bookingTargets)
      for (const f of generateFilePlan(t)) if (f.mode === 'create') creators.set(f.path, (creators.get(f.path) ?? new Set()).add(t.kind));
    for (const [, kinds] of creators) expect(kinds.size).toBe(1);
    // Two use-cases never share a use-case file.
    const files = BOOKING_USE_CASES.map((a) => generateIdentifiers(target('use-case', `booking/${a}`)).useCaseFile);
    expect(new Set(files).size).toBe(files.length);
  });

  it('kebab → identifier is injective (no two canonical names share an identifier)', () => {
    expect(parseGenerateTarget('domain', 'a-b1').ok).toBe(true);
    expect(parseGenerateTarget('domain', 'a-b-1')).toMatchObject({ ok: false, problem: 'not-kebab-case' });
    expect(generateIdentifiers(target('domain', 'online-payment'))).toEqual({ module: 'onlinePayment', type: 'OnlinePayment', useCaseFile: null, useCaseFunction: null });
  });

  it('preconditions of each kind are fixed', () => {
    expect(Object.fromEntries(GENERATE_KINDS.map((k) => [k, preconditionsFor(k)]))).toEqual({
      domain: ['no-unfinished-journal', 'starter-layout', 'module-new-or-generated'],
      'use-case': ['no-unfinished-journal', 'starter-layout', 'domain-present', 'anchors-recognized'],
      repository: ['no-unfinished-journal', 'starter-layout', 'domain-present', 'anchors-recognized', 'schema-present'],
      router: ['no-unfinished-journal', 'starter-layout', 'domain-present', 'use-case-present', 'access-specified', 'anchors-recognized'],
    });
    for (const id of GENERATE_PRECONDITION_IDS) {
      const p = GENERATE_PRECONDITIONS[id];
      expect(p.ruleId).toMatch(RULE_ID_PATTERN);
      expect(p.ruleId in GENERATE_RULES).toBe(true);
    }
    for (const r of Object.keys(GENERATE_RULES)) expect(r).toMatch(RULE_ID_PATTERN);
  });

  it('the repository composition edit applies only once the module is wired', () => {
    const comp = generateFilePlan(target('repository', 'booking')).find((f) => f.integrationPoint === 'api-composition-root');
    expect(comp?.condition).toBe('module-wired');
    expect(generateFilePlan(target('router', 'booking')).every((f) => f.condition === 'always')).toBe(true);
  });
});

describe('AT02: refused names', () => {
  const cases: [string, GenerateKind, string, string[], string][] = [
    ['parent traversal', 'domain', '../x', [], 'traversal'],
    ['traversal in a use-case', 'use-case', 'booking/../x', [], 'traversal'],
    ['traversal to another module', 'use-case', '../booking', [], 'traversal'],
    ['nested path', 'domain', 'booking/x', [], 'wrong-arity'],
    ['dot segment', 'domain', './booking', [], 'empty-or-dot-segment'],
    ['absolute path', 'domain', '/etc', [], 'absolute'],
    ['drive letter', 'domain', 'C:booking', [], 'absolute'],
    ['backslash', 'domain', 'a\\..\\b', [], 'backslash'],
    ['empty', 'domain', '', [], 'empty'],
    ['control character', 'domain', 'book\ning', [], 'control-character'],
    ['NFD', 'domain', 'café', [], 'not-nfc'],
    ['upper case', 'domain', 'Booking', [], 'not-kebab-case'],
    ['snake case', 'domain', 'online_payment', [], 'not-kebab-case'],
    ['leading digit', 'domain', '1booking', [], 'not-kebab-case'],
    ['digit-led part', 'domain', 'a-b-1', [], 'not-kebab-case'],
    ['trailing space', 'domain', 'booking ', [], 'not-kebab-case'],
    ['one letter', 'domain', 'b', [], 'too-short'],
    ['too long', 'domain', 'a'.repeat(33), [], 'too-long'],
    ['use-case without action', 'use-case', 'booking', [], 'wrong-arity'],
    ['reserved: tool name', 'domain', 'studio', [], 'reserved'],
    ['reserved: kata', 'router', 'kata', [], 'reserved'],
    ['reserved: core capability', 'domain', 'database', [], 'reserved'],
    ['reserved: layout word', 'domain', 'shared', [], 'reserved'],
    ['reserved: layer name', 'domain', 'domain', [], 'reserved'],
    ['reserved: app', 'domain', 'app', [], 'reserved'],
    ['reserved: JS keyword', 'domain', 'class', [], 'reserved'],
    ['reserved: TS keyword', 'domain', 'interface', [], 'reserved'],
    ['reserved: tRPC key', 'router', 'then', [], 'reserved'],
    ['reserved: tRPC key as action', 'use-case', 'booking/call', [], 'reserved'],
    ['reserved: Object.prototype member', 'domain', 'to-string', [], 'reserved'],
    ['reserved: Object.prototype member as action', 'use-case', 'booking/value-of', [], 'reserved'],
    ['reserved: global type', 'domain', 'promise', [], 'reserved'],
    ['reserved: domain-kit marker', 'domain', 'domain-error', [], 'reserved'],
    ['reserved: Windows device name', 'domain', 'con', [], 'reserved'],
    ['reserved: Windows device name com1', 'domain', 'com1', [], 'reserved'],
    ['case-only difference from an existing module', 'domain', 'booking', ['Booking'], 'case-collision'],
    ['case-only difference, use-case', 'use-case', 'booking/create', ['BOOKING'], 'case-collision'],
    ['case-only difference, router', 'router', 'online-payment', ['Online-Payment'], 'case-collision'],
  ];
  it.each(cases)('%s', (_n, kind, raw, existing, problem) => {
    const r = parseGenerateTarget(kind, raw, existing);
    expect(r).toMatchObject({ ok: false, problem });
  });

  it('accepts canonical names, including the same module spelled exactly as on disk', () => {
    expect(parseGenerateTarget('domain', 'booking', ['booking', 'system']).ok).toBe(true);
    expect(parseGenerateTarget('use-case', 'booking/delete').ok).toBe(true); // → deleteBooking, not the keyword
    expect(parseGenerateTarget('router', 'online-payment').ok).toBe(true);
  });

  it('refuses a non-canonical spelling without rewriting it or offering a derived spelling', () => {
    expect(parseGenerateTarget('domain', 'OnlinePayment')).toEqual({ ok: false, problem: 'not-kebab-case', segment: 'module' });
    expect(parseGenerateTarget('use-case', 'booking/CancelAll')).toEqual({ ok: false, problem: 'not-kebab-case', segment: 'action' });
    expect(parseGenerateTarget('domain', '日本語')).toEqual({ ok: false, problem: 'not-kebab-case', segment: 'module' });
  });

  it('never echoes the refused value (canary)', () => {
    for (const raw of [`../${CANARY}`, `${CANARY.toUpperCase()}`, `x/${CANARY}`, `${CANARY}\n`]) {
      const r = parseGenerateTarget('domain', raw);
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r).toLowerCase()).not.toContain(CANARY);
    }
  });

  it('never echoes a refused value that has a canonical kebab form (canary)', () => {
    // Every one of these converts cleanly to kebab-case, so a "did you mean" spelling would carry the value.
    const named = ['KataCanarySecret', 'kata_canary_secret', 'Kata Canary Secret', 'KATACANARYSECRET'];
    for (const raw of named) {
      for (const [kind, arg] of [
        ['domain', raw],
        ['use-case', `booking/${raw}`],
        ['use-case', `${raw}/create`],
      ] as const) {
        const r = parseGenerateTarget(kind, arg);
        expect(r.ok).toBe(false);
        expect(JSON.stringify(r)).not.toMatch(/canary|secret/i);
      }
    }
  });

  it('refuses planned paths that collide with an existing path after case folding', () => {
    const planned = generateFilePlan(target('domain', 'booking')).map((f) => f.path);
    expect(caseCollisions(planned, ['packages/modules/Booking/domain/x.ts'])).toEqual(planned);
    expect(caseCollisions(planned, ['packages/modules/booking/domain/Booking.ts'])).toEqual(['packages/modules/booking/domain/booking.ts']);
    expect(caseCollisions(planned, ['packages/modules/booking/domain/booking.ts', 'packages/modules/system/index.ts'])).toEqual([]);
  });
});

// ---- --json output ----
const H = (c: string) => c.repeat(64);
function domainOutput() {
  const t = target('domain', 'booking');
  const files = generateFilePlan(t);
  return {
    schemaVersion: 1,
    command: 'generate',
    operationId: 'op_gen_booking01',
    status: 'planned',
    exitCode: 0,
    dryRun: true,
    revision: { base: null, dirty: null },
    planDigest: H('a'),
    diagnostics: [{ ruleId: 'kata/generate/skeleton', severity: 'info', message: 'Generated files are a skeleton (TODO, it.todo), not a finished feature.' }] as Record<string, unknown>[],
    changes: files.map((f, i) => ({ path: f.path, action: 'create', preimageSha256: null, postimageSha256: H(String(i + 1)) })) as Record<string, unknown>[],
    data: {
      kind: 'domain',
      target: { module: 'booking', action: null },
      identifiers: generateIdentifiers(t),
      options: { access: null },
      templateVersion: 'generate-templates@1',
      rulesVersion: 'architecture-rules@1',
      skeleton: true,
      preconditions: preconditionsFor('domain').map((id) => ({ id, satisfied: true })),
      files: files.map((f) => ({ path: f.path, layer: f.layer, mode: f.mode, integrationPoint: f.integrationPoint, condition: f.condition, state: 'planned-create' })),
      unroutedUseCases: [] as string[],
    },
  };
}
type Out = ReturnType<typeof domainOutput>;

function rerunOutput(): Out {
  const o = clone(domainOutput());
  o.status = 'already-applied';
  o.dryRun = false;
  o.changes = [];
  o.data.files = o.data.files.map((f) => ({ ...f, state: f.path.endsWith('booking.ts') ? 'drifted' : 'unchanged' }));
  o.diagnostics.push({ ruleId: 'kata/generate/drift', severity: 'warning', sourcePath: 'packages/modules/booking/domain/booking.ts', message: 'Changed since it was generated; kept as is.' });
  return o;
}

describe('generate --json output', () => {
  it('a dry-run plan is valid and also a valid common output', () => {
    const o = domainOutput();
    expect(validate(CommandOutputSchema, o).ok).toBe(true);
    const r = validate(GenerateOutputSchema, o);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  });

  it('a re-run with a user-changed file is a no-op that reports drift', () => {
    const r = validate(GenerateOutputSchema, rerunOutput());
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  });

  it('a refused name needs no data', () => {
    const o = {
      ...domainOutput(),
      status: 'invalid-input',
      exitCode: 2,
      planDigest: null,
      changes: undefined,
      data: undefined,
      diagnostics: [{ ruleId: 'kata/generate/invalid-name', severity: 'error', message: 'Name must be kebab-case: lower-case letters and digits, words joined by single hyphens.' }],
    };
    expect(validate(GenerateOutputSchema, JSON.parse(JSON.stringify(o))).ok).toBe(true);
  });

  const cases: [string, () => unknown, RegExp][] = [
    ['change missing for a planned file', () => ({ ...domainOutput(), changes: domainOutput().changes.slice(1) }), /has a create change/],
    ['a delete change', () => {
      const o = domainOutput();
      o.changes[0] = { path: o.changes[0]!.path, action: 'delete', preimageSha256: H('b'), postimageSha256: null };
      return o;
    }, /never deletes|has a create change/],
    ['a change outside the path table', () => {
      const o = domainOutput();
      o.changes.push({ path: 'packages/modules/booking/extra.ts', action: 'create', preimageSha256: null, postimageSha256: H('c') });
      return o;
    }, /outside the path table/],
    ['files not following the path table', () => {
      const o = domainOutput();
      o.data.files[0]!.path = 'packages/domain/booking/booking.ts';
      return o;
    }, /path table/],
    ['wrong layer', () => {
      const o = domainOutput();
      o.data.files[1]!.layer = 'adapter';
      return o;
    }, /path table/],
    ['identifier not from the naming rule', () => {
      const o = domainOutput();
      o.data.identifiers.type = 'Bookings';
      return o;
    }, /naming rule/],
    ['drift without its diagnostic', () => {
      const o = rerunOutput();
      o.diagnostics = o.diagnostics.filter((d) => d.ruleId !== 'kata/generate/drift');
      return o;
    }, /drift on its path/],
    ['drifted file overwritten', () => {
      const o = rerunOutput();
      o.data.files[0]!.state = 'planned-modify';
      return o;
    }, /never modified/],
    ['no-op reported as ok', () => ({ ...rerunOutput(), status: 'ok' }), /already-applied/],
    ['skeleton notice missing', () => ({ ...domainOutput(), diagnostics: [] }), /skeleton/],
    ['unknown generate rule', () => {
      const o = domainOutput();
      o.diagnostics.push({ ruleId: 'kata/generate/overwrite', severity: 'info', message: 'x' });
      return o;
    }, /unknown kata\/generate rule/],
    ['access on a domain plan', () => {
      const o = domainOutput();
      (o.data.options as { access: string | null }).access = 'public';
      return o;
    }, /access/],
    ['not marked as a skeleton', () => {
      const o = domainOutput();
      (o.data as { skeleton: boolean }).skeleton = false;
      return o;
    }, /expected true|Invalid input/],
    ['file content in data', () => {
      const o = domainOutput();
      (o.data as Record<string, unknown>).content = 'export {}';
      return o;
    }, /ADR-025|Unrecognized key/],
    ['a plan without data', () => ({ ...domainOutput(), data: undefined }), /carries data/],
    ['wrong command', () => ({ ...domainOutput(), command: 'add' }), /not a generate output/],
    ['a whole file target into .claude', () => {
      const o = domainOutput();
      o.data.files[0]!.path = '.claude/settings.json';
      return o;
    }, /invalid path|path table/],
  ];
  it.each(cases)('rejects: %s', (_n, make, message) => {
    const r = validate(GenerateOutputSchema, JSON.parse(JSON.stringify(make())));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.message).join('\n')).toMatch(message);
  });

  it('the rule table maps every error to a refusing status', () => {
    for (const [rule, status] of Object.entries(GENERATE_RULES))
      if (status !== null) expect(['invalid-input', 'incompatible', 'recovery-pending'], rule).toContain(status);
  });
});
