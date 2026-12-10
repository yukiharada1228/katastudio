// tRPC router of the booking module. Procedures call the use-cases directly (C2) and turn a returned failure
// into the shared application error, which platform/trpc maps to the error contract.
import {
  conflict,
  notFound,
  unavailable,
  validationFailure,
  type ApplicationError,
} from "../../../shared/application-errors";
import type { Result } from "../../../shared/result";
import { publicProcedure, t } from "../../../platform/trpc/init";
import { cancelBooking } from "../application/cancel-booking";
import { createBooking } from "../application/create-booking";
import { deleteBooking } from "../application/delete-booking";
import type { BookingFailure } from "../application/failures";
import { getBooking } from "../application/get-booking";
import { getBookingHistory } from "../application/get-booking-history";
import { listBookings } from "../application/list-bookings";
import type { BookingDeps, BookingSummary } from "../application/ports";
import { summarizeBookings } from "../application/summarize-bookings";
import { updateBooking } from "../application/update-booking";
import type { Booking } from "../domain/booking";
import {
  bookingHistoryOutput,
  bookingIdInput,
  bookingListOutput,
  bookingOutput,
  bookingSummaryOutput,
  createBookingInput,
  deletedBookingOutput,
  listBookingsInput,
  updateBookingInput,
} from "../contracts";

interface BookingView {
  readonly id: string;
  readonly slot: string;
  readonly partySize: number;
  readonly status: "active" | "cancelled";
}

function toApplicationError(failure: BookingFailure): ApplicationError {
  switch (failure.kind) {
    case "invalid-id":
      return validationFailure("Id is invalid.", "INVALID_BOOKING_ID");
    case "invalid-slot":
      return validationFailure("Slot must be a valid YYYY-MM-DDTHH:MM.", "INVALID_SLOT");
    case "invalid-party-size":
      return validationFailure(`Party size must be between 1 and ${failure.max}.`, "INVALID_PARTY_SIZE");
    case "already-cancelled":
      return conflict("The booking is already cancelled.", "ALREADY_CANCELLED");
    case "invalid-limit":
      return validationFailure(`Limit must be between 1 and ${failure.max}.`, "INVALID_LIMIT");
    case "not-found":
      return notFound("Booking not found.", "BOOKING_NOT_FOUND");
    case "storage-unavailable":
      return unavailable("Bookings are unavailable.");
  }
}

function unwrap<T>(result: Result<T, BookingFailure>): T {
  if (!result.ok) throw toApplicationError(result.error);
  return result.value;
}

function toView({ id, slot, partySize, status }: Booking): BookingView {
  return { id, slot, partySize, status };
}

function view(result: Result<Booking, BookingFailure>): BookingView {
  return toView(unwrap(result));
}

export function bookingRouter(deps: BookingDeps) {
  return t.router({
    create: publicProcedure
      .input(createBookingInput)
      .output(bookingOutput)
      .mutation(async ({ input }): Promise<BookingView> => view(await createBooking(deps, input))),
    cancel: publicProcedure
      .input(bookingIdInput)
      .output(bookingOutput)
      .mutation(async ({ input }): Promise<BookingView> => view(await cancelBooking(deps, input.id))),
    get: publicProcedure
      .input(bookingIdInput)
      .output(bookingOutput)
      .query(async ({ input }): Promise<BookingView> => view(await getBooking(deps, input.id))),
    list: publicProcedure
      .input(listBookingsInput)
      .output(bookingListOutput)
      .query(async ({ input }): Promise<BookingView[]> => unwrap(await listBookings(deps, input?.limit)).map(toView)),
    update: publicProcedure
      .input(updateBookingInput)
      .output(bookingOutput)
      .mutation(async ({ input }): Promise<BookingView> =>
        view(await updateBooking(deps, input.id, { slot: input.slot, partySize: input.partySize })),
      ),
    delete: publicProcedure
      .input(bookingIdInput)
      .output(deletedBookingOutput)
      .mutation(async ({ input }): Promise<{ id: string }> => unwrap(await deleteBooking(deps, input.id))),
    history: publicProcedure
      .input(bookingIdInput)
      .output(bookingHistoryOutput)
      .query(async ({ input }) => {
        const { booking, changes } = unwrap(await getBookingHistory(deps, input.id));
        return { booking: toView(booking), changes: changes.map(({ id, slot, partySize }) => ({ id, slot, partySize })) };
      }),
    summary: publicProcedure
      .output(bookingSummaryOutput)
      .query(async (): Promise<BookingSummary> => unwrap(await summarizeBookings(deps))),
  });
}
