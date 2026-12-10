import { createBookingService } from '../features/booking/service.ts';
import { paymentService } from './payment.ts';
import type { Persistence } from './persistence.ts';

export function bookingService(p: Persistence, newId: () => string) {
  return createBookingService({ repository: p.bookings, payments: paymentService(p, newId), newId });
}
