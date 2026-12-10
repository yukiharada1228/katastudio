// Acceptance tests of E15-01 and its Test Plan (normal / edge / failure / security). The goldens
// (domain-golden.test.ts) pin the whole output; these tests state each criterion explicitly so that a golden update
// cannot silently change what the issue requires.
import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { formatGolden } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { analyzeDomain, ProjectConfigError, type DomainReport } from '../src/index.ts';
import { CANARY, tmpProject } from './helpers.ts';
import { analyzeDomainCase, STARTER_BOOKING } from './domain-helpers.ts';

const TSCONFIG = JSON.stringify({
  compilerOptions: { target: 'es2024', module: 'nodenext', moduleResolution: 'nodenext', strict: true, noEmit: true, allowImportingTsExtensions: true },
  include: ['packages/**/*.ts', 'src/**/*.ts'],
});
const KIT = [
  "import type { Result } from './result.ts';",
  'export type Entity<Name extends string, T> = T & { readonly __entity?: Name };',
  'export type ValueObject<Name extends string, T> = T & { readonly __value?: Name };',
  'export type State<EntityName extends string, T> = T & { readonly __stateOf?: EntityName };',
  'export type DomainError<Name extends string, T> = T & { readonly __error?: Name };',
  'export type Operation<I, O, E> = (input: I) => Result<O, E>;',
  '',
].join('\n');
const RESULT = [
  'export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };',
  'export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });',
  '',
].join('\n');
const kitProject = (domain: Record<string, string>): string =>
  tmpProject({ 'tsconfig.json': TSCONFIG, 'packages/shared/domain-kit.ts': KIT, 'packages/shared/result.ts': RESULT, ...domain });

/** the exported name of an element id `<path>#<space>:<name>` */
const short = (id: string | null): string => (id === null ? '∅' : id.slice(id.indexOf(':', id.indexOf('#')) + 1));
const kinds = (r: DomainReport): string[] => r.elements.map((e) => `${e.kind}:${e.name}`);
const edges = (r: DomainReport): string[] => r.transitions.map((t) => `${short(t.operation)}|${short(t.from)}|${short(t.to)}`);
const diags = (r: DomainReport): string[] => r.diagnostics.map((d) => `${d.code}|${d.symbol ?? ''}`);

describe('E15-01-AT01: the booking domain fixture', () => {
  it('extracts the entity, operations, errors and transition candidates of packages/starter/test/fixtures/booking', () => {
    const r = analyzeDomainCase(STARTER_BOOKING);
    expect(r.kit).toEqual({ path: 'packages/shared/domain-kit.ts', found: true });
    expect(r.contexts).toEqual([{ name: 'booking', files: ['packages/modules/booking/domain/booking.ts'] }]);
    expect(kinds(r)).toEqual([
      'value-object:BookingId',
      'value-object:Slot',
      'value-object:PartySize',
      'state:ActiveBooking',
      'state:CancelledBooking',
      'entity:Booking',
      'error:BookingError',
      'operation:placeBooking',
      'operation:rescheduleActiveBooking',
      'operation:cancelActiveBooking',
    ]);
    expect(r.elements.find((e) => e.name === 'ActiveBooking')?.declaredName).toBe('Booking');
    expect(edges(r)).toEqual(['cancelActiveBooking|ActiveBooking|CancelledBooking', 'placeBooking|∅|ActiveBooking']);
    // the input of rescheduleActiveBooking is a type literal holding the state: reported, never guessed nor dropped
    expect(diags(r)).toEqual([
      'domain/unclassified/no-marker|BookingRequest',
      'domain/unclassified/no-marker|RescheduleRequest',
      'domain/transition/unresolved-input|rescheduleActiveBooking',
    ]);
    expect(r.status).toBe('partial');
  });

  it('extracts the same elements and candidates as the E10-04 measurement on the marker fixture', () => {
    const r = analyzeDomainCase('markers');
    const booking = r.elements.filter((e) => e.context === 'booking').map((e) => `${e.kind}:${e.name}`);
    // the 14 intended elements of E10-04 minus rescheduleBooking (no marker: unclassified)
    expect(booking.sort()).toEqual(
      [
        'entity:Booking',
        'entity:Customer',
        'error:BookingError',
        'error:SlotUnavailable',
        'operation:cancelBooking',
        'operation:confirmBooking',
        'operation:createBooking',
        'state:CancelledBooking',
        'state:ConfirmedBooking',
        'state:PendingBooking',
        'value-object:BookingId',
        'value-object:Money',
        'value-object:NotificationChannel',
      ].sort(),
    );
    expect(edges(r).filter((e) => !e.includes('Invoice'))).toEqual([
      'cancelBooking|ConfirmedBooking|CancelledBooking',
      'cancelBooking|PendingBooking|CancelledBooking',
      'confirmBooking|PendingBooking|ConfirmedBooking',
      'createBooking|∅|PendingBooking',
    ]);
    // the six non-elements of E10-04 and the forged / aliased markers: unclassified, never elements
    for (const name of ['BookingRow', 'CreateBookingInput', 'parseBookingId', 'formatYen', 'MAX_PARTY_SIZE', 'isWeekend', 'rescheduleBooking'])
      expect(r.diagnostics.find((d) => d.symbol === name)?.code).toMatch(/^domain\/unclassified\//);
  });

  it('tells apart same-named elements of two contexts by declaration', () => {
    const r = analyzeDomainCase('markers');
    expect(r.elements.filter((e) => e.name === 'Money').map((e) => `${e.context}:${e.id}`)).toEqual([
      'billing:packages/modules/billing/domain/invoice.ts#type:Money',
      'booking:packages/modules/booking/domain/values.ts#type:Money',
    ]);
    expect(edges(r).filter((e) => e.includes('Invoice'))).toEqual(['payInvoice|OpenInvoice|PaidInvoice']);
  });

  it('extracts operation signatures with their declared Result types (Test Plan normal)', () => {
    const r = analyzeDomainCase('markers');
    const create = r.operations.find((o) => o.element.endsWith('#value:createBooking'));
    expect(create).toEqual({
      element: 'packages/modules/booking/domain/operations.ts#value:createBooking',
      signature: { input: 'CreateBookingInput', output: 'PendingBooking', error: 'BookingError | SlotUnavailable' },
      input: [{ name: 'CreateBookingInput', element: null }],
      output: [{ name: 'PendingBooking', element: 'packages/modules/booking/domain/booking.ts#type:PendingBooking' }],
      error: [
        { name: 'BookingError', element: 'packages/modules/booking/domain/values.ts#type:BookingError' },
        { name: 'SlotUnavailable', element: 'packages/modules/booking/domain/values.ts#type:SlotUnavailable' },
      ],
    });
  });
});

describe('E15-01-AT02: an exported function outside the convention is unclassified, never an operation', () => {
  it('lists an exported function of a misplaced domain directory as outside-layout', () => {
    const r = analyzeDomainCase('markers');
    expect(r.elements.map((e) => e.name)).not.toContain('quote');
    expect(r.diagnostics.filter((d) => d.symbol === 'quote').map((d) => `${d.code}|${d.path}|${d.severity}`)).toEqual([
      'domain/unclassified/outside-layout|lib/domain/pricing.ts|info',
    ]);
  });

  it('lists the exports of the §10.4 union-states fixture (no kit markers, src/domain/) as unclassified', () => {
    const r = analyzeDomainCase('union-states');
    expect(r.elements).toEqual([]);
    expect(r.transitions).toEqual([]);
    expect(diags(r)).toEqual(['PendingOrder', 'PaidOrder', 'ShippedOrder', 'Order', 'pay', 'ship'].map((n) => `domain/unclassified/outside-layout|${n}`));
  });

  it('lists exported functions inside the domain without a marker as unclassified, with the function-declaration diagnostic', () => {
    const r = analyzeDomainCase('markers');
    const byName = new Map(r.diagnostics.map((d) => [d.symbol, d.code]));
    expect(byName.get('isWeekend')).toBe('domain/unclassified/function-declaration');
    expect(byName.get('expireBooking')).toBe('domain/unclassified/function-declaration');
    expect(byName.get('rescheduleBooking')).toBe('domain/unclassified/no-marker');
    expect(byName.get('ExpireOperation')).toBe('domain/unclassified/marker-misused');
    expect(byName.get('ArchivedBooking')).toBe('domain/unclassified/marker-misused');
    expect(byName.get('reopenBooking')).toBe('domain/unclassified/marker-misused');
    // a marker outside packages/modules/<context>/domain/ is not an element either
    expect(byName.get('BookingView')).toBe('domain/unclassified/outside-domain');
    // a general exported function outside any domain directory is neither an element nor listed
    expect(byName.has('labelOf')).toBe(false);
    expect(kinds(r).some((k) => /:(isWeekend|expireBooking|rescheduleBooking|ExpireOperation|ArchivedBooking|reopenBooking|BookingView|labelOf)$/.test(k))).toBe(false);
  });

  it('does not take a local type named like a marker for a marker (name strings are never used)', () => {
    const r = analyzeDomainCase('markers');
    expect(r.diagnostics.find((d) => d.symbol === 'BookingRow')?.code).toBe('domain/unclassified/no-marker');
    const noKit = analyzeDomainCase('no-kit');
    expect(noKit.elements).toEqual([]);
    expect(diags(noKit)).toEqual(['domain/unclassified/no-marker|Note', 'domain/unclassified/function-declaration|createNote', 'domain/kit/missing|']);
  });
});

describe('E15-01-AT03: transitions derived from types are marked as candidates', () => {
  it('every transition carries kind candidate and derivation declared-signature', () => {
    for (const id of ['markers', 'transitions', STARTER_BOOKING]) {
      const r = analyzeDomainCase(id);
      expect(r.transitions.length).toBeGreaterThan(0);
      for (const t of r.transitions) expect(t).toMatchObject({ kind: 'candidate', derivation: 'declared-signature' });
    }
  });

  it('derives the E10-04 edge cases (9 edges, 5 diagnostics) and the E15-01 additions', () => {
    const r = analyzeDomainCase('transitions');
    expect([...edges(r)].sort()).toEqual([
      'decideBooking|PendingBooking|CancelledBooking',
      'decideBooking|PendingBooking|ConfirmedBooking',
      'parenBooking|PendingBooking|ConfirmedBooking',
      'restoreBooking|∅|PendingBooking',
      'settleBooking|PendingBooking|CancelledBooking',
      'settleBooking|PendingBooking|ConfirmedBooking',
      'tryBooking|PendingBooking|ConfirmedBooking',
      'voidBooking|ConfirmedBooking|CancelledBooking',
      'walkIn|∅|PendingBooking',
      'withdrawBooking|ConfirmedBooking|CancelledBooking',
      'withdrawBooking|PendingBooking|CancelledBooking',
    ]);
    expect(diags(r).filter((d) => d.startsWith('domain/transition/')).sort()).toEqual(
      [
        // E10-04 (spikes/e10-04/src/truth.ts TRANSITION_EDGES)
        'domain/transition/entity-input|closeBooking',
        'domain/transition/entity-output|touchBooking',
        'domain/transition/unresolved-input|importBooking',
        'domain/transition/unresolved-output|peekBooking',
        'domain/transition/unresolved-output|tryBooking',
        // E15-01: interface extending a state, indexed access, array, alias cycle, two type arguments
        'domain/transition/unresolved-output|rushBooking',
        'domain/transition/unresolved-output|finishBooking',
        'domain/transition/unresolved-output|splitBooking',
        'domain/transition/unresolved-output|loopBooking',
        'domain/transition/undeclared-signature|halfBooking',
      ].sort(),
    );
    // a non-state output is an I/O pair only
    expect(r.operations.find((o) => o.element.endsWith('#value:describeBooking'))?.output).toEqual([{ name: 'string', element: null }]);
  });
});

describe('E15-01-AT03: interface and class inputs are inspected, never taken as known non-states by their spelling', () => {
  const HEAD = [
    "import type { State, Operation, DomainError } from '../../../shared/domain-kit.ts';",
    "import { ok } from '../../../shared/result.ts';",
    "export type Active = State<'B', { readonly status: 'active' }>;",
    "export type Err = DomainError<'Err', { readonly kind: 'x' }>;",
  ];
  const project = (lines: string[]): DomainReport => analyzeDomain(kitProject({ 'packages/modules/b/domain/b.ts': [...HEAD, ...lines, ''].join('\n') }));
  const transitionDiags = (r: DomainReport): string[] => diags(r).filter((d) => d.startsWith('domain/transition/'));

  it('an interface or class holding a state is unresolved, like the same shape written as a type literal (no ∅ → state)', () => {
    const r = project([
      'interface Req { booking: Active; when: string }',
      'class Box { b!: Active }',
      'class Param { constructor(readonly b: Active) {} }',
      'export const viaInterface: Operation<Req, Active, Err> = (i) => ok(i.booking);',
      'export const viaClass: Operation<Box, Active, Err> = (i) => ok(i.b);',
      'export const viaParam: Operation<Param, Active, Err> = (i) => ok(i.b);',
      'export const viaLiteral: Operation<{ booking: Active; when: string }, Active, Err> = (i) => ok(i.booking);',
      "export const outInterface: Operation<string, Req, Err> = () => ok({ booking: { status: 'active' }, when: '' });",
    ]);
    expect(edges(r)).toEqual([]);
    expect(transitionDiags(r)).toEqual([
      'domain/transition/unresolved-input|viaInterface',
      'domain/transition/unresolved-input|viaClass',
      'domain/transition/unresolved-input|viaParam',
      'domain/transition/unresolved-input|viaLiteral',
      'domain/transition/unresolved-output|outInterface',
    ]);
    expect(r.status).toBe('partial');
  });

  it('an interface or class whose members cannot be read from its declaration is unresolved', () => {
    const r = project([
      'interface Method { get(): Active }',
      'interface Merged { when: string }',
      'interface Merged { booking: Active }',
      'interface Nested { inner: Req }',
      'interface Req { booking: Active }',
      'class Untyped { b = 1 }',
      'interface Opaque { b: unknown }',
      "export const m1: Operation<Method, Active, Err> = () => ok({ status: 'active' });",
      "export const m2: Operation<Merged, Active, Err> = () => ok({ status: 'active' });",
      "export const m3: Operation<Nested, Active, Err> = () => ok({ status: 'active' });",
      "export const m4: Operation<Untyped, Active, Err> = () => ok({ status: 'active' });",
      "export const m5: Operation<Opaque, Active, Err> = () => ok({ status: 'active' });",
    ]);
    expect(edges(r)).toEqual([]);
    expect(transitionDiags(r)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5'].map((n) => `domain/transition/unresolved-input|${n}`));
  });

  it('an interface or class whose members are known and hold no state is a creation input', () => {
    const r = project([
      "enum Channel { Web = 'web' }",
      'interface Link { next?: Link; label: string }',
      'interface Req { readonly id: string; readonly count?: number; readonly channel: Channel; readonly at: Date; readonly link: Link; readonly err: Err }',
      'class Cmd { static readonly kind = 1; constructor(readonly id: string) {} }',
      "export const create: Operation<Req, Active, Err> = () => ok({ status: 'active' });",
      "export const createFromCmd: Operation<Cmd, Active, Err> = () => ok({ status: 'active' });",
    ]);
    expect(edges(r)).toEqual(['create|∅|Active', 'createFromCmd|∅|Active']);
    expect(transitionDiags(r)).toEqual([]);
  });
});

describe('E15-01: element ids are unique per declaration', () => {
  it('a type and a value of the same name in one file get different ids', () => {
    const r = analyzeDomain(
      kitProject({
        'packages/modules/b/domain/b.ts': [
          "import type { State, Operation } from '../../../shared/domain-kit.ts';",
          "import { ok } from '../../../shared/result.ts';",
          "export type X = State<'B', { readonly status: 'x' }>;",
          "export const X: Operation<string, X, never> = () => ok({ status: 'x' });",
          '',
        ].join('\n'),
      }),
    );
    expect(r.elements.map((e) => e.id)).toEqual(['packages/modules/b/domain/b.ts#type:X', 'packages/modules/b/domain/b.ts#value:X']);
    expect(r.transitions).toEqual([
      {
        kind: 'candidate',
        derivation: 'declared-signature',
        context: 'b',
        operation: 'packages/modules/b/domain/b.ts#value:X',
        from: null,
        to: 'packages/modules/b/domain/b.ts#type:X',
      },
    ]);
  });

  it('every id of the fixtures is unique', () => {
    for (const id of ['markers', 'transitions', 'unresolved', STARTER_BOOKING]) {
      const ids = analyzeDomainCase(id).elements.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('Test Plan edge: a project without a domain', () => {
  it('returns an empty, complete report', () => {
    for (const r of [analyzeDomainCase('ambiguous-function'), analyzeDomain(tmpProject({ 'tsconfig.json': TSCONFIG, 'src/a.ts': 'export const a = 1;\n' }))]) {
      expect(r.contexts).toEqual([]);
      expect(r.elements).toEqual([]);
      expect(r.transitions).toEqual([]);
      expect(r.diagnostics).toEqual([]);
      expect(r.status).toBe('complete');
      expect(r.notEvaluated).toEqual(['guard-conditions', 'invariants']);
    }
  });

  it('an empty domain directory with the kit gives a context with no element', () => {
    const r = analyzeDomain(kitProject({ 'packages/modules/empty/domain/index.ts': 'export {};\n' }));
    expect(r.contexts).toEqual([{ name: 'empty', files: ['packages/modules/empty/domain/index.ts'] }]);
    expect(r.elements).toEqual([]);
    expect(r.status).toBe('complete');
  });
});

describe('Test Plan failure: declarations whose types do not resolve are reported as unresolved', () => {
  it('reports an unresolved marker, unresolved signature members and a file with syntax errors', () => {
    const r = analyzeDomainCase('unresolved');
    expect(r.status).toBe('partial');
    expect(kinds(r)).toEqual(['state:OpenOrder', 'state:ClosedOrder', 'operation:closeOrder', 'operation:archiveOrder']);
    expect(diags(r)).toEqual([
      'domain/file/parse-error|',
      'domain/unclassified/unresolved-type|Order',
      'domain/transition/unresolved-input|closeOrder',
      'domain/transition/unresolved-input|archiveOrder',
    ]);
    for (const d of r.diagnostics) expect(d.severity).toBe('warning');
    // the state member of a partly unresolved input still yields its edge; no creation is guessed
    expect(edges(r)).toEqual(['archiveOrder|OpenOrder|ClosedOrder']);
  });

  it('reports huge and symlinked domain files as skipped', () => {
    const root = kitProject({
      'packages/modules/big/domain/big.ts': `export type Big = string;\n// ${'x'.repeat(5000)}\n`,
      'packages/modules/big/domain/real.ts': 'export type Real = string;\n',
    });
    symlinkSync(join(root, 'packages/modules/big/domain/real.ts'), join(root, 'packages/modules/big/domain/link.ts'));
    const r = analyzeDomain(root, { maxFileBytes: 4096 });
    expect(diags(r)).toEqual(['domain/file/skipped|', 'domain/file/skipped|', 'domain/unclassified/no-marker|Real']);
    expect(r.diagnostics.filter((d) => d.code === 'domain/file/skipped').map((d) => d.path)).toEqual([
      'packages/modules/big/domain/big.ts',
      'packages/modules/big/domain/link.ts',
    ]);
    expect(r.status).toBe('partial');
  });

  it('throws a configuration error for a missing tsconfig', () => {
    expect(() => analyzeDomain(tmpProject({ 'src/a.ts': '' }))).toThrow(ProjectConfigError);
  });
});

describe('Test Plan security', () => {
  it('never executes the analyzed code and never puts secrets, values or absolute paths in the output', () => {
    const root = kitProject({
      '.env': `TOKEN=${CANARY}\n`,
      'packages/modules/sec/domain/sec.ts': [
        "import { writeFileSync } from 'node:fs';",
        "import type { State, Operation } from '../../../shared/domain-kit.ts';",
        "import { ok } from '../../../shared/result.ts';",
        `// ${CANARY}`,
        `export const token = '${CANARY}';`,
        "writeFileSync(new URL('./EXECUTED', import.meta.url), 'yes');",
        "export type Open = State<'Door', { readonly status: 'open' }>;",
        "export const open: Operation<string, Open, never> = (s) => ok({ status: s === 'x' ? 'open' : 'open' });",
        '',
      ].join('\n'),
    });
    const r = analyzeDomain(root);
    expect(existsSync(join(root, 'packages/modules/sec/domain/EXECUTED'))).toBe(false);
    const text = formatGolden(r);
    expect(text).not.toContain(CANARY);
    expect(text).not.toContain(root);
    expect(text).not.toContain('.env');
    expect(kinds(r)).toEqual(['state:Open', 'operation:open']);
    expect(edges(r)).toEqual(['open|∅|Open']);
  });

  it('bounds the type texts copied into the output', () => {
    const long = Array.from({ length: 60 }, (_, i) => `'v${i}'`).join(' | ');
    const r = analyzeDomain(
      kitProject({
        'packages/modules/t/domain/t.ts': [
          "import type { State, Operation } from '../../../shared/domain-kit.ts';",
          "import { ok } from '../../../shared/result.ts';",
          "export type S = State<'T', { readonly status: 's' }>;",
          `export const op: Operation<${long}, S, never> = () => ok({ status: 's' });`,
          '',
        ].join('\n'),
      }),
    );
    const sig = r.operations[0]?.signature.input ?? '';
    expect(sig.length).toBeLessThanOrEqual(200);
    expect(sig.endsWith('…')).toBe(true);
  });
});
