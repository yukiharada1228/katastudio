import { t, unwrap } from '../../../platform/trpc.ts';
import { confirmBooking, type ConfirmBookingDeps } from '../application/confirm-booking.ts';
import { createBooking, type CreateBookingDeps } from '../application/create-booking.ts';
import { cancelBooking } from '../application/cancel-booking.ts';
import { cancelBookingInput, confirmBookingInput, createBookingInput } from '../contracts.ts';

export function bookingRouter(deps: CreateBookingDeps & ConfirmBookingDeps) {
  return t.router({
    create: t.procedure.input(createBookingInput).mutation(async ({ input }) => unwrap(await createBooking(deps, input))),
    confirm: t.procedure.input(confirmBookingInput).mutation(async ({ input }) => unwrap(await confirmBooking(deps, input))),
    cancel: t.procedure.input(cancelBookingInput).mutation(async ({ input }) => unwrap(await cancelBooking(deps, input))),
  });
}
