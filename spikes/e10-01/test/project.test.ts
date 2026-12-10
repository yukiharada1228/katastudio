// Edge extraction: every syntactic form that names a module becomes an edge, and only forms that are erased from the
// emitted JavaScript count as type-only (verbatimModuleSyntax + Node type stripping keep `import { type X }` as a
// side-effect import `import {} from '...'`).
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { SPIKE } from '../src/measure.ts';
import { loadProject } from '../src/project.ts';

const PROBE = 'packages/domain/shared/_probe.ts';
const ADAPTER = 'packages/adapters/persistence/drizzle-booking-repository.ts';
const SOURCE = [
  "import type { DrizzleBookingRepository as T1 } from '../../adapters/persistence/drizzle-booking-repository.ts';",
  "import { type DrizzleBookingRepository as T2 } from '../../adapters/persistence/memory-booking-repository.ts';",
  "export type { Booking } from '../booking/booking.ts';",
  "export { type Payment } from '../payment/payment.ts';",
  "export type T3 = import('../../adapters/persistence/drizzle-payment-repository.ts').DrizzlePaymentRepository;",
  "/** @import { Db } from '../../infrastructure/database/client.ts' */",
  'export const x = 1;',
  "export const load = () => import('../../adapters/persistence/memory-payment-repository.ts');",
  'export type U = T1 | T2;',
].join('\n');

test('every module reference is an edge; only erased forms are type-only', () => {
  const p = loadProject(join(SPIKE, 'fixtures', 'a-layer'), new Map([[PROBE, SOURCE]]));
  const got = p.edges.filter((e) => e.from === PROBE).map((e) => [e.line, e.kind, e.typeOnly, e.to]);
  assert.deepEqual(got, [
    [1, 'import', true, ADAPTER],
    [2, 'import', false, 'packages/adapters/persistence/memory-booking-repository.ts'],
    [3, 'reexport', true, 'packages/domain/booking/booking.ts'],
    [4, 'reexport', false, 'packages/domain/payment/payment.ts'],
    [5, 'import-type', true, 'packages/adapters/persistence/drizzle-payment-repository.ts'],
    [6, 'jsdoc-import', true, 'packages/infrastructure/database/client.ts'],
    [8, 'dynamic', false, 'packages/adapters/persistence/memory-payment-repository.ts'],
  ]);
});

test('Node type stripping keeps inline-type-only imports as runtime imports (why they are not type-only)', () => {
  const js = stripTypeScriptTypes("import { type A } from './a.ts';\nimport type { B } from './b.ts';\nexport { type C } from './c.ts';\n");
  assert.match(js, /import \{\s*\} from '\.\/a\.ts'/);
  assert.doesNotMatch(js, /\.\/b\.ts/);
  assert.match(js, /export \{\s*\} from '\.\/c\.ts'/);
});

test('`import x = require()` and `/// <reference path>` are edges too', () => {
  const src = "/// <reference path=\"../booking/booking.ts\" />\nimport r = require('../payment/payment.ts');\nexport const y = r;\n";
  const p = loadProject(join(SPIKE, 'fixtures', 'a-layer'), new Map([[PROBE, src]]));
  const got = p.edges.filter((e) => e.from === PROBE).map((e) => [e.kind, e.typeOnly, e.to]);
  assert.deepEqual(got, [
    ['reference', true, 'packages/domain/booking/booking.ts'],
    ['require', false, 'packages/domain/payment/payment.ts'],
  ]);
});
