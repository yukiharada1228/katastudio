// Every table of the app, re-exported from each module's public entry (`packages/modules/<context>/index.ts`). This
// file is what the migration generator reads (ADR-016). The starter has no table: its initial migration
// (migrations/20261210171550_init) creates none. A module that adds tables exports them here, e.g.
// `export { bookings } from "../../../packages/modules/booking";` (see test/fixtures/booking).
export {};
