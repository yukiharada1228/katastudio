// The booking fixture app (test/fixtures/booking) through the starter's Hono app on workerd: the composition
// root wires the Drizzle adapter from the D1 binding without running a query, and the use-case results reach the
// error contract (E10-02 test plan normal / edge / failure / security).
import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../apps/api/src/app";
import type { Bindings } from "../apps/api/src/bindings";
import { compose, createPlatform } from "./fixtures/booking/apps/api/src/composition";
import { createAppRouter } from "./fixtures/booking/apps/api/src/router";
import { resetBookingsTable } from "./fixtures/booking/packages/modules/booking/test/d1-table";
import { json, mutationRequest, queryUrl, type TrpcErrorBody } from "./helpers";

type Ok<T> = { result: { data: T } };
interface BookingBody {
  id: string;
  slot: string;
  partySize: number;
  status: string;
}

/** A D1 binding that records every method call made on it. */
function recordingD1(target: D1Database): { db: D1Database; calls: string[] } {
  const calls: string[] = [];
  const db = new Proxy(target, {
    get(obj, prop, receiver) {
      const value: unknown = Reflect.get(obj, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(prop));
        return (value as (...a: unknown[]) => unknown).apply(obj, args);
      };
    },
  });
  return { db, calls };
}

const app = createApp((bindings) => createAppRouter(compose(bindings)));
const call = (request: string | Request, bindings: Bindings = env) => app.request(request, undefined, bindings);

beforeEach(async () => {
  await resetBookingsTable(env.DB);
});

describe("composition root of the booking fixture", () => {
  it("binds the repository port to the Drizzle adapter over the D1 binding", () => {
    const platform = createPlatform(env);
    // Db does not expose $client (ADR-019 D-2 (b)); the test reads the runtime property to see the binding.
    expect(Reflect.get(platform.db, "$client")).toBe(env.DB);
    const deps = compose(env, { db: platform.db, newId: () => "bk-1" });
    expect(Object.keys(deps.booking.bookings).sort()).toEqual(["add", "findById", "findHistory", "list", "markCancelled", "remove", "reschedule", "summarize"]);
    expect(deps.booking.newId()).toBe("bk-1");
  });

  it("runs no database call while composing", () => {
    const { db, calls } = recordingD1(env.DB);
    compose({ DB: db });
    createAppRouter(compose({ DB: db }));
    expect(calls).toEqual([]);
  });

  it("reaches the database only when a procedure runs", async () => {
    const { db, calls } = recordingD1(env.DB);
    const res = await call(queryUrl("booking.get", { id: "missing" }), { DB: db });
    expect(res.status).toBe(404);
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("booking procedures", () => {
  it("creates, reads and cancels a booking", async () => {
    const created = await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 3 }));
    expect(created.status).toBe(200);
    const booking = (await json<Ok<BookingBody>>(created)).result.data;
    expect(booking).toMatchObject({ slot: "2026-12-24T19:00", partySize: 3, status: "active" });
    expect(booking.id).toMatch(/^[0-9a-f-]{36}$/);

    const read = await call(queryUrl("booking.get", { id: booking.id }));
    expect((await json<Ok<BookingBody>>(read)).result.data).toEqual(booking);

    const cancelled = await call(mutationRequest("booking.cancel", { id: booking.id }));
    expect(cancelled.status).toBe(200);
    expect((await json<Ok<BookingBody>>(cancelled)).result.data).toEqual({ ...booking, status: "cancelled" });
  });

  it("answers the forbidden transition with 409 ALREADY_CANCELLED", async () => {
    const created = await json<Ok<BookingBody>>(await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 3 })));
    await call(mutationRequest("booking.cancel", { id: created.result.data.id }));
    const again = await call(mutationRequest("booking.cancel", { id: created.result.data.id }));
    expect(again.status).toBe(409);
    const body = await json<TrpcErrorBody>(again);
    expect(body.error.data.applicationCode).toBe("ALREADY_CANCELLED");
    expect(body.error.message).toBe("The booking is already cancelled.");
  });

  it.each([
    [{ slot: "2026-12-24T19:00", partySize: 9 }, "INVALID_PARTY_SIZE"],
    [{ slot: "2026-02-30T19:00", partySize: 2 }, "INVALID_SLOT"],
    [{ slot: "2026-12-24T19:00" }, "VALIDATION_ERROR"],
  ])("answers an invalid request %j with 400 %s", async (input, code) => {
    const res = await call(mutationRequest("booking.create", input));
    expect(res.status).toBe(400);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe(code);
  });

  it("answers an unknown id with 404 BOOKING_NOT_FOUND", async () => {
    const res = await call(mutationRequest("booking.cancel", { id: "missing" }));
    expect(res.status).toBe(404);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("BOOKING_NOT_FOUND");
  });
});

describe("a failing database", () => {
  const logged: string[] = [];
  beforeEach(() => {
    logged.length = 0;
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("becomes a fixed 500 without the cause in the response or the log", async () => {
    // The table is missing: every query fails with a D1 error that names the SQL.
    await env.DB.prepare("DROP TABLE bookings").run();
    const res = await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 2 }));
    expect(res.status).toBe(500);
    const text = await res.text();
    const body = JSON.parse(text) as TrpcErrorBody;
    expect(body.error.message).toBe("An internal server error occurred.");
    expect(body.error.data.stack).toBeUndefined();
    for (const leak of ["bookings", "SQL", "D1_ERROR", "no such table"]) {
      expect(text).not.toContain(leak);
      expect(logged.join("\n")).not.toContain(leak);
    }
    expect(logged.length).toBe(1);
  });
});
