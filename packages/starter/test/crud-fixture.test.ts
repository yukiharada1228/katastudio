// E09-05-AT01: CRUD of the booking fixture (test/fixtures/booking) against the local D1 in workerd, through the
// typed tRPC router (createCaller, checked by the compiler) and through HTTP (the starter's Hono app). Invalid input
// is a 400. Edge: empty database, zero rows, maximum-length input. Failure: a missing D1 binding.
import { env } from "cloudflare:test";
import { TRPCError } from "@trpc/server";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { createApp } from "../apps/api/src/app";
import type { Bindings } from "../apps/api/src/bindings";
import { compose as composeStarter, createPlatform as createStarterPlatform } from "../apps/api/src/composition";
import { MissingD1BindingError } from "../packages/platform/db/d1-binding";
import { compose, createPlatform } from "./fixtures/booking/apps/api/src/composition";
import { createAppRouter, type AppRouter } from "./fixtures/booking/apps/api/src/router";
import { resetBookingsTable } from "./fixtures/booking/packages/modules/booking/test/d1-table";
import { BASE, json, mutationRequest, queryUrl, type TrpcErrorBody } from "./helpers";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

type Ok<T> = { result: { data: T } };
type Out = inferRouterOutputs<AppRouter>["booking"];
type In = inferRouterInputs<AppRouter>["booking"];

const app = createApp((bindings) => createAppRouter(compose(bindings)));
const call = (request: string | Request, bindings: Bindings = env) => app.request(request, undefined, bindings);
const caller = () => createAppRouter(compose(env)).createCaller({ userId: null });

beforeEach(async () => {
  await resetBookingsTable(env.DB);
});

describe("AT01: create → list → update → delete through the typed tRPC caller", () => {
  it("keeps the procedure types (input and output inferred from the Zod contracts)", () => {
    expectTypeOf<In["update"]>().toEqualTypeOf<{ id: string; slot: string; partySize: number }>();
    expectTypeOf<Out["list"]>().toEqualTypeOf<{ id: string; slot: string; partySize: number; status: "active" | "cancelled" }[]>();
    expectTypeOf<Out["delete"]>().toEqualTypeOf<{ id: string }>();
  });

  it("succeeds on the local D1", async () => {
    const trpc = caller();
    expect(await trpc.booking.list()).toEqual([]);
    const created = await trpc.booking.create({ slot: "2026-12-24T19:00", partySize: 2 });
    expect(created).toMatchObject({ slot: "2026-12-24T19:00", partySize: 2, status: "active" });
    expect(await trpc.booking.list({ limit: 10 })).toEqual([created]);
    const updated = await trpc.booking.update({ id: created.id, slot: "2026-12-31T20:00", partySize: 6 });
    expect(updated).toEqual({ ...created, slot: "2026-12-31T20:00", partySize: 6 });
    expect(await trpc.booking.get({ id: created.id })).toEqual(updated);
    expect(await trpc.booking.delete({ id: created.id })).toEqual({ id: created.id });
    expect(await trpc.booking.list()).toEqual([]);
    // The rows really are in (and gone from) the local D1.
    expect((await env.DB.prepare("SELECT count(*) AS n FROM bookings").first<{ n: number }>())?.n).toBe(0);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM booking_changes").first<{ n: number }>())?.n).toBe(0);
  });

  it("rejects invalid input with a BAD_REQUEST error", async () => {
    const trpc = caller();
    // @ts-expect-error partySize is required by the contract
    await expect(trpc.booking.update({ id: "bk-1", slot: "2026-12-24T19:00" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(trpc.booking.list({ limit: 0 })).rejects.toBeInstanceOf(TRPCError);
  });
});

describe("AT01: the same CRUD over HTTP (/api/trpc)", () => {
  it("creates, lists, updates and deletes", async () => {
    const created = (await json<Ok<Out["create"]>>(await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 3 })))).result.data;
    const listed = await call(queryUrl("booking.list", { limit: 5 }));
    expect(listed.status).toBe(200);
    expect((await json<Ok<Out["list"]>>(listed)).result.data).toEqual([created]);

    const updated = await call(mutationRequest("booking.update", { id: created.id, slot: "2026-12-25T12:30", partySize: 4 }));
    expect(updated.status).toBe(200);
    expect((await json<Ok<Out["update"]>>(updated)).result.data).toEqual({ ...created, slot: "2026-12-25T12:30", partySize: 4 });

    const deleted = await call(mutationRequest("booking.delete", { id: created.id }));
    expect(deleted.status).toBe(200);
    expect((await json<Ok<Out["delete"]>>(deleted)).result.data).toEqual({ id: created.id });
    const after = await call(queryUrl("booking.get", { id: created.id }));
    expect(after.status).toBe(404);
  });

  it("lists nothing on an empty database (zero rows, no input)", async () => {
    const res = await call(`${BASE}/api/trpc/booking.list`);
    expect(res.status).toBe(200);
    expect((await json<Ok<Out["list"]>>(res)).result.data).toEqual([]);
  });

  it.each([
    ["booking.update", { id: "bk-1", slot: "2026-12-24T19:00" }, "VALIDATION_ERROR"],
    ["booking.update", { id: "bk-1", slot: "2026-12-24T19:00", partySize: "2" }, "VALIDATION_ERROR"],
    ["booking.update", { id: "x".repeat(65), slot: "2026-12-24T19:00", partySize: 2 }, "VALIDATION_ERROR"],
    ["booking.update", { id: "bk-1", slot: "2026-12-24T19:00:00", partySize: 2 }, "VALIDATION_ERROR"],
    ["booking.delete", { id: "" }, "VALIDATION_ERROR"],
    ["booking.delete", {}, "VALIDATION_ERROR"],
  ])("answers %s %j with 400 %s", async (procedure, input, code) => {
    const res = await call(mutationRequest(procedure, input));
    expect(res.status).toBe(400);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.data.applicationCode).toBe(code);
    expect(body.error.data.stack).toBeUndefined();
  });

  it.each([{ limit: 0 }, { limit: 101 }, { limit: 1.5 }, { limit: "5" }])("answers booking.list %j with 400", async (input) => {
    const res = await call(queryUrl("booking.list", input));
    expect(res.status).toBe(400);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("VALIDATION_ERROR");
  });

  it("answers a domain rule violation of an update with 400 and its code", async () => {
    const created = (await json<Ok<Out["create"]>>(await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 3 })))).result.data;
    for (const [input, code] of [
      [{ slot: "2026-02-30T19:00", partySize: 2 }, "INVALID_SLOT"],
      [{ slot: "2026-12-24T19:00", partySize: 9 }, "INVALID_PARTY_SIZE"],
    ] as const) {
      const res = await call(mutationRequest("booking.update", { id: created.id, ...input }));
      expect(res.status).toBe(400);
      expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe(code);
    }
  });

  it("answers the update of a cancelled booking with 409 and an unknown id with 404", async () => {
    const created = (await json<Ok<Out["create"]>>(await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 3 })))).result.data;
    await call(mutationRequest("booking.cancel", { id: created.id }));
    const cancelled = await call(mutationRequest("booking.update", { id: created.id, slot: "2026-12-25T12:30", partySize: 2 }));
    expect(cancelled.status).toBe(409);
    expect((await json<TrpcErrorBody>(cancelled)).error.data.applicationCode).toBe("ALREADY_CANCELLED");
    const missing = await call(mutationRequest("booking.delete", { id: "missing" }));
    expect(missing.status).toBe(404);
    expect((await json<TrpcErrorBody>(missing)).error.data.applicationCode).toBe("BOOKING_NOT_FOUND");
  });

  it("accepts maximum-length input (64-character id, 16-character slot, party of 8)", async () => {
    const created = (await json<Ok<Out["create"]>>(await call(mutationRequest("booking.create", { slot: "2026-12-24T19:00", partySize: 8 })))).result.data;
    expect(created.partySize).toBe(8);
    const longId = "x".repeat(64);
    const res = await call(mutationRequest("booking.update", { id: longId, slot: "2026-12-31T23:59", partySize: 8 }));
    expect(res.status).toBe(404);
  });
});

describe("a missing D1 binding", () => {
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

  it("fails when the composition root builds the platform, naming the binding", () => {
    const noDb = {} as Bindings;
    expect(() => createStarterPlatform(noDb)).toThrow(MissingD1BindingError);
    expect(() => createStarterPlatform(noDb)).toThrow(/"DB".*wrangler\.jsonc/);
    expect(() => composeStarter(noDb)).toThrow(MissingD1BindingError);
    expect(() => createPlatform(noDb)).toThrow(MissingD1BindingError);
  });

  it("answers a request with the fixed 500 and logs the error by name", async () => {
    const res = await createApp().request(queryUrl("system.echo", { text: "x" }), undefined, {});
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("wrangler");
    expect(logged.join("\n")).toContain('"errorName":"MissingD1BindingError"');
    const fixture = await call(queryUrl("booking.list"), {} as Bindings);
    expect(fixture.status).toBe(500);
  });
});
