// Failures the booking use-cases return. Domain errors pass through; the rest are the application's own.
import type { BookingError } from "../domain/booking";

export type BookingFailure =
  | BookingError
  | { readonly kind: "not-found" }
  | { readonly kind: "invalid-limit"; readonly max: number }
  /** A port threw. The cause stays out of the value: it can carry SQL, parameters or other server data. */
  | { readonly kind: "storage-unavailable" };

export const storageUnavailable: BookingFailure = { kind: "storage-unavailable" };
