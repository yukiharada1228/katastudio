import { DrizzleBookingRepository } from '../../../packages/adapters/persistence/drizzle-booking-repository.ts';
import { DrizzlePaymentRepository } from '../../../packages/adapters/persistence/drizzle-payment-repository.ts';
import { MemoryBookingRepository } from '../../../packages/adapters/persistence/memory-booking-repository.ts';
import { MemoryPaymentRepository } from '../../../packages/adapters/persistence/memory-payment-repository.ts';
import type { BookingRepository } from '../../../packages/application/booking/index.ts';
import { authorizePayment, type PaymentRepository } from '../../../packages/application/payment/index.ts';
import type { Db } from '../../../packages/infrastructure/database/client.ts';
import { createAppRouter } from './router.ts';

/** The only place that joins ports to concrete adapters. */
function compose(bookings: BookingRepository, payments: PaymentRepository, newId: () => string) {
  const payment = { payments, newId };
  return createAppRouter({
    booking: { bookings, newId, payments: { authorize: (input) => authorizePayment(payment, input) } },
    payment,
  });
}

export function composeD1(db: Db, newId: () => string) {
  return compose(new DrizzleBookingRepository(db), new DrizzlePaymentRepository(db), newId);
}

export function composeInMemory(newId: () => string) {
  return compose(new MemoryBookingRepository(), new MemoryPaymentRepository(), newId);
}
