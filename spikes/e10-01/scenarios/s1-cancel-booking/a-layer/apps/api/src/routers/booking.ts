import { cancelBooking, confirmBooking, createBooking, type ConfirmBookingDeps, type CreateBookingDeps } from '../../../../packages/application/booking/index.ts';
import { cancelBookingInput, confirmBookingInput, createBookingInput } from '../../../../packages/contracts/booking.ts';
import { t, unwrap } from '../trpc.ts';

export function bookingRouter(deps: CreateBookingDeps & ConfirmBookingDeps) {
  return t.router({
    create: t.procedure.input(createBookingInput).mutation(async ({ input }) => unwrap(await createBooking(deps, input))),
    confirm: t.procedure.input(confirmBookingInput).mutation(async ({ input }) => unwrap(await confirmBooking(deps, input))),
    cancel: t.procedure.input(cancelBookingInput).mutation(async ({ input }) => unwrap(await cancelBooking(deps, input))),
  });
}
