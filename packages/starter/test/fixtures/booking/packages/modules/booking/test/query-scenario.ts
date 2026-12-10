// E29-01: the JOIN (findHistory) and aggregation (summarize) scenario, run unchanged against every
// BookingRepository. It covers the empty store (COUNT 0, SUM NULL → 0), a booking without change (the NULL row of
// the LEFT JOIN), changes ordered by id, and the totals after cancellations and a removal.
import type { BookingRepository } from "../application/ports";
import type { ActiveBooking, BookingId, CancelledBooking } from "../domain/booking";

const active = (id: string, slot: string, partySize: number) => ({ id, slot, partySize, status: "active" }) as unknown as ActiveBooking;
const cancelled = (booking: ActiveBooking) => ({ ...booking, status: "cancelled" }) as unknown as CancelledBooking;

export async function runQueryScenario(repo: BookingRepository): Promise<[string, unknown][]> {
  const a = active("bk-a", "2026-12-24T19:00", 2);
  const b = active("bk-b", "2026-12-25T12:30", 4);
  const c = active("bk-c", "2026-12-26T08:00", 3);
  const steps: [string, () => Promise<unknown>][] = [
    ["summary (empty)", () => repo.summarize()],
    ["history (missing)", () => repo.findHistory("bk-a" as BookingId)],
    ["add a, b, c", async () => [await repo.add(a), await repo.add(b), await repo.add(c)]],
    ["history a (no change)", () => repo.findHistory("bk-a" as BookingId)],
    ["summary (no change)", () => repo.summarize()],
    ["reschedule a (ch-2)", () => repo.reschedule(active("bk-a", "2026-12-24T20:00", 5), "ch-2")],
    ["reschedule a (ch-1)", () => repo.reschedule(active("bk-a", "2026-12-24T21:00", 6), "ch-1")],
    ["reschedule b (ch-3)", () => repo.reschedule(active("bk-b", "2026-12-25T13:00", 1), "ch-3")],
    ["history a (changes by id)", () => repo.findHistory("bk-a" as BookingId)],
    ["history c (no change)", () => repo.findHistory("bk-c" as BookingId)],
    ["cancel c", () => repo.markCancelled(cancelled(c))],
    ["summary (2 active, 1 cancelled)", () => repo.summarize()],
    [
      "cancel a and b",
      async () => [
        await repo.markCancelled(cancelled(active("bk-a", "2026-12-24T21:00", 6))),
        await repo.markCancelled(cancelled(active("bk-b", "2026-12-25T13:00", 1))),
      ],
    ],
    ["summary (no active: SUM is NULL)", () => repo.summarize()],
    ["remove a", () => repo.remove("bk-a" as BookingId)],
    ["history a (removed)", () => repo.findHistory("bk-a" as BookingId)],
    ["summary (after removal)", () => repo.summarize()],
  ];
  const transcript: [string, unknown][] = [];
  for (const [name, step] of steps) transcript.push([name, await step()]);
  return transcript;
}

const zero = { activeBookings: 0, cancelledBookings: 0, activeGuests: 0, changes: 0, changedBookings: 0 };

export const expectedQueryTranscript: [string, unknown][] = [
  ["summary (empty)", zero],
  ["history (missing)", null],
  ["add a, b, c", [undefined, undefined, undefined]],
  ["history a (no change)", { booking: { id: "bk-a", slot: "2026-12-24T19:00", partySize: 2, status: "active" }, changes: [] }],
  ["summary (no change)", { ...zero, activeBookings: 3, activeGuests: 9 }],
  ["reschedule a (ch-2)", "updated"],
  ["reschedule a (ch-1)", "updated"],
  ["reschedule b (ch-3)", "updated"],
  [
    "history a (changes by id)",
    {
      booking: { id: "bk-a", slot: "2026-12-24T21:00", partySize: 6, status: "active" },
      changes: [
        { id: "ch-1", slot: "2026-12-24T21:00", partySize: 6 },
        { id: "ch-2", slot: "2026-12-24T20:00", partySize: 5 },
      ],
    },
  ],
  ["history c (no change)", { booking: { id: "bk-c", slot: "2026-12-26T08:00", partySize: 3, status: "active" }, changes: [] }],
  ["cancel c", "updated"],
  ["summary (2 active, 1 cancelled)", { activeBookings: 2, cancelledBookings: 1, activeGuests: 7, changes: 3, changedBookings: 2 }],
  ["cancel a and b", ["updated", "updated"]],
  ["summary (no active: SUM is NULL)", { activeBookings: 0, cancelledBookings: 3, activeGuests: 0, changes: 3, changedBookings: 2 }],
  ["remove a", "deleted"],
  ["history a (removed)", null],
  ["summary (after removal)", { activeBookings: 0, cancelledBookings: 2, activeGuests: 0, changes: 1, changedBookings: 1 }],
];
