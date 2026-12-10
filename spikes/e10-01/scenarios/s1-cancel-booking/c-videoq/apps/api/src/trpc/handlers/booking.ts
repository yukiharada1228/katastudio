import type { BookingService } from '../../features/booking/service.ts';
import { unwrap, type HandlersFor } from './shared.ts';

export function bookingHandlers(service: BookingService): HandlersFor<'booking'> {
  return {
    'booking.create': async (input) => unwrap(await service.create(input)),
    'booking.confirm': async (input) => unwrap(await service.confirm(input)),
    'booking.cancel': async (input) => unwrap(await service.cancel(input)),
  };
}
