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
import type { BookingFailure } from "../application/failures";
import { getBooking } from "../application/get-booking";
import type { BookingDeps } from "../application/ports";
import type { Booking } from "../domain/booking";
import { bookingIdInput, bookingOutput, createBookingInput } from "../contracts";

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
    case "not-found":
      return notFound("Booking not found.", "BOOKING_NOT_FOUND");
    case "storage-unavailable":
      return unavailable("Bookings are unavailable.");
  }
}

function view(result: Result<Booking, BookingFailure>): BookingView {
  if (!result.ok) throw toApplicationError(result.error);
  const { id, slot, partySize, status } = result.value;
  return { id, slot, partySize, status };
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
  });
}
