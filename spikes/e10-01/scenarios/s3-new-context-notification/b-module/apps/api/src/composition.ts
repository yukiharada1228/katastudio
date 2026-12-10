import {
  DrizzleBookingRepository,
  MemoryBookingRepository,
  type BookingRepository,
} from '../../../packages/modules/booking/index.ts';
import { DrizzleNoticeRepository, MemoryNoticeRepository, type NoticeRepository } from '../../../packages/modules/notification/index.ts';
import {
  DrizzlePaymentRepository,
  MemoryPaymentRepository,
  authorizePayment,
  type PaymentRepository,
} from '../../../packages/modules/payment/index.ts';
import type { Db } from '../../../packages/platform/db.ts';
import { createAppRouter } from './router.ts';

/** The only place that joins ports to concrete adapters. */
function compose(bookings: BookingRepository, payments: PaymentRepository, notices: NoticeRepository, newId: () => string) {
  const payment = { payments, newId };
  return createAppRouter({
    booking: { bookings, newId, payments: { authorize: (input) => authorizePayment(payment, input) } },
    payment,
    notification: { notices },
  });
}

export function composeD1(db: Db, newId: () => string) {
  return compose(new DrizzleBookingRepository(db), new DrizzlePaymentRepository(db), new DrizzleNoticeRepository(db), newId);
}

export function composeInMemory(newId: () => string) {
  return compose(new MemoryBookingRepository(), new MemoryPaymentRepository(), new MemoryNoticeRepository(), newId);
}
