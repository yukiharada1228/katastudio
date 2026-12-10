// E09-05: the CRUD scenario (create → list → update → delete), run unchanged against every BookingRepository.
// Kept apart from booking-scenario.ts so the E10-02 transcript stays as it was.
import { cancelBooking } from "../application/cancel-booking";
import { createBooking } from "../application/create-booking";
import { deleteBooking } from "../application/delete-booking";
import { getBooking } from "../application/get-booking";
import { listBookings } from "../application/list-bookings";
import type { BookingRepository } from "../application/ports";
import { updateBooking } from "../application/update-booking";

export async function runCrudScenario(bookings: BookingRepository): Promise<[string, unknown][]> {
  // Ids are drawn by create (booking ids) and update (change ids). "ch-1" is drawn twice to make the second
  // update's change record collide: the adapter throws and nothing of that update is stored.
  const ids = ["bk-b", "bk-a", "ch-1", "ch-1", "ch-2"];
  const deps = { bookings, newId: () => ids.shift() ?? "id-x" };
  const steps: [string, () => Promise<unknown>][] = [
    ["list (empty)", () => listBookings(deps)],
    ["create b", () => createBooking(deps, { slot: "2026-12-25T12:30", partySize: 2 })],
    ["create a", () => createBooking(deps, { slot: "2026-12-24T19:00", partySize: 4 })],
    ["list (by slot)", () => listBookings(deps)],
    ["list (limit 1)", () => listBookings(deps, 1)],
    ["list (limit 0)", () => listBookings(deps, 0)],
    ["update b", () => updateBooking(deps, "bk-b", { slot: "2026-12-23T18:00", partySize: 3 })],
    ["update b (change id collides: nothing stored)", () => updateBooking(deps, "bk-b", { slot: "2026-12-31T23:30", partySize: 8 })],
    ["get b (first update only)", () => getBooking(deps, "bk-b")],
    ["update b (invalid slot)", () => updateBooking(deps, "bk-b", { slot: "2026-13-01T00:00", partySize: 3 })],
    ["update missing", () => updateBooking(deps, "missing", { slot: "2026-12-23T18:00", partySize: 3 })],
    ["cancel a", () => cancelBooking(deps, "bk-a")],
    ["update a (cancelled)", () => updateBooking(deps, "bk-a", { slot: "2026-12-23T18:00", partySize: 3 })],
    ["list (after updates)", () => listBookings(deps)],
    ["delete b", () => deleteBooking(deps, "bk-b")],
    ["delete b again", () => deleteBooking(deps, "bk-b")],
    ["delete a (cancelled)", () => deleteBooking(deps, "bk-a")],
    ["list (empty again)", () => listBookings(deps)],
  ];
  const transcript: [string, unknown][] = [];
  for (const [name, step] of steps) transcript.push([name, await step()]);
  return transcript;
}

const a = { id: "bk-a", slot: "2026-12-24T19:00", partySize: 4, status: "active" };
const b = { id: "bk-b", slot: "2026-12-25T12:30", partySize: 2, status: "active" };
const b1 = { ...b, slot: "2026-12-23T18:00", partySize: 3 };

export const expectedCrudTranscript: [string, unknown][] = [
  ["list (empty)", { ok: true, value: [] }],
  ["create b", { ok: true, value: b }],
  ["create a", { ok: true, value: a }],
  ["list (by slot)", { ok: true, value: [a, b] }],
  ["list (limit 1)", { ok: true, value: [a] }],
  ["list (limit 0)", { ok: false, error: { kind: "invalid-limit", max: 100 } }],
  ["update b", { ok: true, value: b1 }],
  ["update b (change id collides: nothing stored)", { ok: false, error: { kind: "storage-unavailable" } }],
  ["get b (first update only)", { ok: true, value: b1 }],
  ["update b (invalid slot)", { ok: false, error: { kind: "invalid-slot" } }],
  ["update missing", { ok: false, error: { kind: "not-found" } }],
  ["cancel a", { ok: true, value: { ...a, status: "cancelled" } }],
  ["update a (cancelled)", { ok: false, error: { kind: "already-cancelled", id: "bk-a" } }],
  ["list (after updates)", { ok: true, value: [b1, { ...a, status: "cancelled" }] }],
  ["delete b", { ok: true, value: { id: "bk-b" } }],
  ["delete b again", { ok: false, error: { kind: "not-found" } }],
  ["delete a (cancelled)", { ok: true, value: { id: "bk-a" } }],
  ["list (empty again)", { ok: true, value: [] }],
];
