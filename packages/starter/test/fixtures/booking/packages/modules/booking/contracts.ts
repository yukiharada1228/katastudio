// Zod input/output of the booking procedures. Business rules (slot format, party size) stay in the domain;
// the contract only fixes the shape and bounds the size of what reaches it.
import { z } from "zod";
import { textValueSchema } from "../../platform/validation/text-value";

export const createBookingInput = z.object({
  slot: textValueSchema.max(16, "Slot must be YYYY-MM-DDTHH:MM."),
  partySize: z.number().int(),
});

export const bookingIdInput = z.object({
  id: textValueSchema.min(1, "Id is required.").max(64, "Id must be at most 64 characters."),
});

export const updateBookingInput = bookingIdInput.extend(createBookingInput.shape);

export const listBookingsInput = z
  .object({ limit: z.number().int().min(1, "Limit must be at least 1.").max(100, "Limit must be at most 100.").optional() })
  .optional();

export const bookingOutput = z.object({
  id: z.string(),
  slot: z.string(),
  partySize: z.number().int(),
  status: z.enum(["active", "cancelled"]),
});

export const bookingListOutput = z.array(bookingOutput);

export const deletedBookingOutput = z.object({ id: z.string() });

export const bookingHistoryOutput = z.object({
  booking: bookingOutput,
  changes: z.array(z.object({ id: z.string(), slot: z.string(), partySize: z.number().int() })),
});

export const bookingSummaryOutput = z.object({
  activeBookings: z.number().int(),
  cancelledBookings: z.number().int(),
  activeGuests: z.number().int(),
  changes: z.number().int(),
  changedBookings: z.number().int(),
});
