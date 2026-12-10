// One use-case scenario, run unchanged against every BookingRepository (E10-02-AT02). It returns what each step
// returned, so the runs can be compared with each other and with the expected transcript.
import { cancelBooking } from "../application/cancel-booking";
import { createBooking } from "../application/create-booking";
import { getBooking } from "../application/get-booking";
import { listBookings } from "../application/list-bookings";
import type { BookingRepository } from "../application/ports";

export async function runBookingScenario(bookings: BookingRepository): Promise<[string, unknown][]> {
  // The rejected request still draws an id; the fourth create reuses "bk-2" to make the adapter throw.
  const ids = ["bk-1", "bk-rejected", "bk-2", "bk-2"];
  const deps = { bookings, newId: () => ids.shift() ?? "bk-x" };
  const steps: [string, () => Promise<unknown>][] = [
    ["create", () => createBooking(deps, { slot: "2026-12-24T19:00", partySize: 4 })],
    ["create (party too large)", () => createBooking(deps, { slot: "2026-12-24T19:00", partySize: 9 })],
    ["create second", () => createBooking(deps, { slot: "2026-12-25T12:30", partySize: 1 })],
    ["create (duplicate id: adapter throws)", () => createBooking(deps, { slot: "2026-12-25T12:30", partySize: 1 })],
    ["list", () => listBookings(deps)],
    ["get", () => getBooking(deps, "bk-1")],
    ["cancel", () => cancelBooking(deps, "bk-1")],
    ["get after cancel", () => getBooking(deps, "bk-1")],
    ["cancel again (forbidden transition)", () => cancelBooking(deps, "bk-1")],
    ["get missing", () => getBooking(deps, "missing")],
    ["cancel missing", () => cancelBooking(deps, "missing")],
    ["get second (untouched)", () => getBooking(deps, "bk-2")],
    ["list after cancel", () => listBookings(deps)],
  ];
  const transcript: [string, unknown][] = [];
  for (const [name, step] of steps) transcript.push([name, await step()]);
  return transcript;
}

const first = { id: "bk-1", slot: "2026-12-24T19:00", partySize: 4 };
const second = { id: "bk-2", slot: "2026-12-25T12:30", partySize: 1 };

export const expectedTranscript: [string, unknown][] = [
  ["create", { ok: true, value: { ...first, status: "active" } }],
  ["create (party too large)", { ok: false, error: { kind: "invalid-party-size", max: 8 } }],
  ["create second", { ok: true, value: { ...second, status: "active" } }],
  ["create (duplicate id: adapter throws)", { ok: false, error: { kind: "storage-unavailable" } }],
  ["list", { ok: true, value: [{ ...first, status: "active" }, { ...second, status: "active" }] }],
  ["get", { ok: true, value: { ...first, status: "active" } }],
  ["cancel", { ok: true, value: { ...first, status: "cancelled" } }],
  ["get after cancel", { ok: true, value: { ...first, status: "cancelled" } }],
  ["cancel again (forbidden transition)", { ok: false, error: { kind: "already-cancelled", id: "bk-1" } }],
  ["get missing", { ok: false, error: { kind: "not-found" } }],
  ["cancel missing", { ok: false, error: { kind: "not-found" } }],
  ["get second (untouched)", { ok: true, value: { ...second, status: "active" } }],
  ["list after cancel", { ok: true, value: [{ ...first, status: "cancelled" }, { ...second, status: "active" }] }],
];
