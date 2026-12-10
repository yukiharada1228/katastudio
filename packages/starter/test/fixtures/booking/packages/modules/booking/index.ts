// Public entry of the booking module (ADR-041). It exports only what the outside wires or reads, by name:
// - apps/api/src/router.ts: the router factory;
// - apps/api/src/composition.ts: the adapter it binds to the ports, and the deps type it fills;
// - apps/api/src/db-schema.ts (and a referencing module's schema): the table.
// Domain operations, use-cases, the in-memory adapter (tests import it directly) and `export *` stay out, so a
// new file in the module never becomes public by accident and an import of this entry loads as little as possible.
export { bookingRouter } from "./adapters/router";
export { createDrizzleBookingRepository } from "./adapters/drizzle-booking-repository";
export { bookingChanges, bookingReceipts, bookings } from "./adapters/schema";
export type { BookingDeps, BookingRepository } from "./application/ports";
