import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appRouter, t } from '../packages/trpc/src/index.ts';
import { composeInMemory } from '../apps/api/src/composition.ts';

test('videoq-shape fixture: create -> confirm -> payment (in-memory adapters through the tRPC router)', async () => {
  let n = 0;
  const caller = t.createCallerFactory(appRouter)(composeInMemory(() => `id-${++n}`));
  const booking = await caller.booking.create({ slot: '2026-12-24T10:00', customer: 'guest', amount: 3000, partySize: 2 });
  const confirmed = await caller.booking.confirm({ bookingId: booking.id });
  assert.equal(confirmed.status, 'confirmed');
  assert.equal((await caller.payment.byBooking({ bookingId: booking.id }))?.amount, 3000);
  await assert.rejects(caller.booking.confirm({ bookingId: booking.id }), /not-pending/);
  await assert.rejects(caller.booking.create({ slot: 's', customer: 'c', amount: 0, partySize: 2 }), /too_small|Too small|>0/i);
});
