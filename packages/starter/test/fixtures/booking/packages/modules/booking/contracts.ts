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

export const bookingOutput = z.object({
  id: z.string(),
  slot: z.string(),
  partySize: z.number().int(),
  status: z.enum(["active", "cancelled"]),
});

export const bookingListOutput = z.array(bookingOutput);
