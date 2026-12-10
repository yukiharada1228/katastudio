// The real generated-app template (packages/starter) and its booking fixture (E09-05), the schema shapes this
// analyzer targets: drizzle-orm 1.0.0-rc.6 sqlite-core, modules/<ctx>/adapters/schema.ts and the receipt columns
// of packages/platform/db/mutation-receipts.ts. The starter's node_modules is not installed in CI; the analyzer does
// not need it (bare specifiers are never resolved). The facts are asserted rather than pinned in a golden so that
// unrelated starter changes do not break this package's tests.
import { checkVisitOrderDeterminism, formatGolden } from '@katastudio/analyzer-core';
import { validateEnvelope } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import { extractDbSchema, toDbGraph } from '../src/index.ts';
import { STARTER } from './helpers.ts';

const BOOKING_SCHEMA = 'test/fixtures/booking/packages/modules/booking/adapters/schema.ts';

describe('packages/starter', () => {
  it('the initial schema (apps/ and packages/, no example tables) is analyzed without failure: zero tables', () => {
    const r = extractDbSchema(STARTER, { schema: ['apps', 'packages'] });
    expect(r.failed).toBe(false);
    expect(r.files.filter((f) => f.status !== 'analyzed')).toEqual([]);
    expect(r.files.map((f) => f.path)).toContain('packages/platform/db/mutation-receipts.ts');
    expect(r.tables).toEqual([]);
    expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const v = validateEnvelope(toDbGraph(r));
    expect(v.ok && v.envelope.status).toBe('complete');
  });

  it('the booking fixture: three tables, the FK of booking_changes and the receipt columns of the platform helper', () => {
    const r = extractDbSchema(STARTER, { schema: [BOOKING_SCHEMA] });
    expect(r.diagnostics).toEqual([]);
    expect(r.tables.map((t) => [t.variable, t.tableName, t.columns.map((c) => `${c.columnName}:${c.dataType}:${c.notNull ? 'nn' : 'null'}`)])).toEqual([
      ['bookingChanges', 'booking_changes', ['id:text:nn', 'booking_id:text:nn', 'slot:text:nn', 'party_size:integer:nn']],
      ['bookingReceipts', 'booking_mutation_receipts', ['token:text:nn', 'kind:text:nn', 'resource_id:text:nn', 'effect_applied:integer:nn']],
      ['bookings', 'bookings', ['id:text:nn', 'slot:text:nn', 'party_size:integer:nn', 'status:text:nn']],
    ]);
    const receipts = r.tables.find((t) => t.variable === 'bookingReceipts');
    // the columns come from the starter's own helper, reached through the fixture's `export *` shim
    expect(new Set(receipts?.columns.map((c) => c.source.path))).toEqual(new Set(['packages/platform/db/mutation-receipts.ts']));
    expect(receipts?.primaryKeys.map((p) => p.columns)).toEqual([['token']]);
    expect(r.tables.find((t) => t.variable === 'bookings')?.columns.find((c) => c.key === 'status')?.enumValues).toEqual(['active', 'cancelled']);
    const fks = r.tables.flatMap((t) => t.foreignKeys.map((f) => [t.variable, f.columns, f.target.status === 'resolved' ? [f.target.table.variable, f.target.columns] : f.target.status]));
    expect(fks).toEqual([['bookingChanges', ['bookingId'], ['bookings', ['id']]]]);
    const v = validateEnvelope(toDbGraph(r));
    expect(v.ok && v.envelope.status).toBe('complete');
  });

  it('is deterministic across visit orders', () => {
    const det = checkVisitOrderDeterminism((order) => formatGolden(extractDbSchema(STARTER, { schema: [BOOKING_SCHEMA, 'packages'], order })), 3);
    expect(det.identical).toBe(true);
  });
});
