// E29-01-AT01: CRUD, JOIN and aggregation of the booking fixture (test/fixtures/booking) on the local D1 in workerd,
// through the typed tRPC router and over HTTP. Every query of the fixture's repository is a Drizzle builder
// (adapters/drizzle-booking-repository.ts); the boundary checks (test/boundaries/persistence.test.ts, ESLint) keep
// it that way. Edge: zero rows (SUM NULL → 0). Failure: a D1 failure is the module's unavailable error without SQL or values.
import { env } from "cloudflare:test";
import type { inferRouterOutputs } from "@trpc/server";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { createApp } from "../apps/api/src/app";
import { compose } from "./fixtures/booking/apps/api/src/composition";
import { createAppRouter, type AppRouter } from "./fixtures/booking/apps/api/src/router";
import { resetBookingsTable } from "./fixtures/booking/packages/modules/booking/test/d1-table";
import { json, queryUrl, type TrpcErrorBody } from "./helpers";

type Ok<T> = { result: { data: T } };
type Out = inferRouterOutputs<AppRouter>["booking"];

const caller = () => createAppRouter(compose(env)).createCaller({ userId: null });
const app = createApp((bindings) => createAppRouter(compose(bindings)));

beforeEach(async () => {
  await resetBookingsTable(env.DB);
});

describe("AT01: CRUD, JOIN and aggregation through the typed tRPC caller", () => {
  it("keeps the procedure types", () => {
    expectTypeOf<Out["summary"]>().toEqualTypeOf<{ activeBookings: number; cancelledBookings: number; activeGuests: number; changes: number; changedBookings: number }>();
    expectTypeOf<Out["history"]["changes"]>().toEqualTypeOf<{ id: string; slot: string; partySize: number }[]>();
  });

  it("succeeds on the local D1", async () => {
    const trpc = caller();
    expect(await trpc.booking.summary()).toEqual({ activeBookings: 0, cancelledBookings: 0, activeGuests: 0, changes: 0, changedBookings: 0 });
    const a = await trpc.booking.create({ slot: "2026-12-24T19:00", partySize: 2 });
    const b = await trpc.booking.create({ slot: "2026-12-25T12:30", partySize: 4 });
    expect(await trpc.booking.history({ id: a.id })).toEqual({ booking: a, changes: [] });
    const a1 = await trpc.booking.update({ id: a.id, slot: "2026-12-24T20:00", partySize: 3 });
    const history = await trpc.booking.history({ id: a.id });
    expect(history.booking).toEqual(a1);
    expect(history.changes).toEqual([{ id: expect.any(String) as string, slot: "2026-12-24T20:00", partySize: 3 }]);
    await trpc.booking.cancel({ id: b.id });
    expect(await trpc.booking.summary()).toEqual({ activeBookings: 1, cancelledBookings: 1, activeGuests: 3, changes: 1, changedBookings: 1 });
    await expect(trpc.booking.history({ id: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    // The change row is in the local D1 (not in memory).
    expect((await env.DB.prepare("SELECT count(*) AS n FROM booking_changes WHERE booking_id = ?").bind(a.id).first<{ n: number }>())?.n).toBe(1);
  });
});

describe("AT01: the same over HTTP", () => {
  it("history and summary", async () => {
    const empty = await app.request(queryUrl("booking.summary", undefined), undefined, env);
    expect(empty.status).toBe(200);
    expect((await json<Ok<Out["summary"]>>(empty)).result.data.activeGuests).toBe(0);
    const missing = await app.request(queryUrl("booking.history", { id: "missing" }), undefined, env);
    expect(missing.status).toBe(404);
  });

  it("a D1 failure is the unavailable error without SQL, driver message or values", async () => {
    await env.DB.prepare("DROP TABLE booking_mutation_receipts").run();
    await env.DB.prepare("DROP TABLE booking_changes").run();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const res = await app.request(queryUrl("booking.summary", undefined), undefined, env);
      // The application's "unavailable" (503) is INTERNAL_SERVER_ERROR in tRPC (platform/trpc/error-mapping.ts).
      expect(res.status).toBe(500);
      const body = await json<TrpcErrorBody>(res);
      expect(body.error.data.code).toBe("INTERNAL_SERVER_ERROR");
      const text = JSON.stringify(body);
      expect(text).not.toMatch(/select|booking_changes|D1_ERROR|SQLITE|Failed query/i);
    } finally {
      errorLog.mockRestore();
    }
  });
});
