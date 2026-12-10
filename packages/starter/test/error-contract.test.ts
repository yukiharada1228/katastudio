// The error contract on workerd (E09-02 test plan failure / security): application failures keep their code and
// a mapped status, internal exceptions become a fixed 500 without message, stack or cause.
import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp } from "../apps/api/src/app";
import { handleError } from "../packages/platform/http/error-handler";
import { HttpError, statusOfFailure } from "../packages/platform/http/errors";
import { apiStatusToTrpcCode, toTrpcFailure } from "../packages/platform/trpc/error-mapping";
import { protectedProcedure, publicProcedure, t } from "../packages/platform/trpc/init";
import { ApplicationError, conflict, forbidden, notFound, tooLarge, unavailable, validationFailure, type FailureKind } from "../packages/shared/application-errors";
import { BASE, json, mutationRequest, queryUrl, type TrpcErrorBody } from "./helpers";

// A value that must never reach a response body or a log line.
const SECRET = "db-password-do-not-leak";

const failures: Record<string, () => ApplicationError> = {
  validation: () => validationFailure("Bad value.", "BAD_VALUE"),
  unauthorized: () => new ApplicationError("unauthorized", "SIGN_IN_REQUIRED", "Sign in first."),
  forbidden: () => forbidden("Not yours."),
  not_found: () => notFound("No such thing."),
  conflict: () => conflict("Already exists.", "DUPLICATE"),
  too_large: () => tooLarge("Too big."),
  unavailable: () => unavailable("Try later."),
};

const testRouter = t.router({
  fail: publicProcedure.input(z.object({ kind: z.string() })).query(({ input }) => {
    const make = failures[input.kind];
    if (!make) throw new Error("unknown kind");
    throw make();
  }),
  hidden: publicProcedure.query(() => {
    throw new ApplicationError("conflict", "HIDDEN", `internal detail ${SECRET}`, { secretField: SECRET }, false);
  }),
  withDetails: publicProcedure.query(() => {
    throw new ApplicationError("validation", "FIELD_ERRORS", "Check the fields.", { name: ["Too short."] });
  }),
  crash: publicProcedure.query(() => {
    throw new Error(`connection failed: postgres://user:${SECRET}@db.internal/app`);
  }),
  badOutput: publicProcedure.output(z.object({ id: z.number() })).query(() => ({ id: SECRET }) as unknown as { id: number }),
  mine: protectedProcedure.query(({ ctx }) => ctx.userId),
  write: publicProcedure.input(z.object({ value: z.string() })).mutation(({ input }) => input.value),
});

function testApp() {
  const app = createApp(() => testRouter);
  app.get("/raw/crash", () => {
    throw new Error(`raw failure ${SECRET}`);
  });
  app.get("/raw/application", () => {
    throw conflict("Raw conflict.", "RAW_CONFLICT");
  });
  app.get("/raw/hidden", () => {
    throw new HttpError(409, "RAW_HIDDEN", `hidden ${SECRET}`, false);
  });
  app.get("/raw/unavailable", () => {
    throw unavailable(`backend ${SECRET}`);
  });
  return app;
}

const call = (input: string | Request) => testApp().request(input, undefined, env);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("application failures through tRPC", () => {
  it.each([
    ["validation", 400, "BAD_REQUEST", "BAD_VALUE", "Bad value."],
    ["unauthorized", 401, "UNAUTHORIZED", "SIGN_IN_REQUIRED", "Sign in first."],
    ["forbidden", 403, "FORBIDDEN", "FORBIDDEN", "Not yours."],
    ["not_found", 404, "NOT_FOUND", "NOT_FOUND", "No such thing."],
    ["conflict", 409, "CONFLICT", "DUPLICATE", "Already exists."],
    ["too_large", 413, "PAYLOAD_TOO_LARGE", "VALIDATION_ERROR", "Too big."],
  ])("maps %s to HTTP %i (%s) and keeps the application code", async (kind, status, code, applicationCode, message) => {
    const res = await call(queryUrl("fail", { kind }));
    expect(res.status).toBe(status);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.data.code).toBe(code);
    expect(body.error.data.applicationCode).toBe(applicationCode);
    expect(body.error.message).toBe(message);
    expect(body.error.data.stack).toBeUndefined();
  });

  it("treats unavailable as an internal failure: 500 with a fixed message and only the application code", async () => {
    const res = await call(queryUrl("fail", { kind: "unavailable" }));
    expect(res.status).toBe(500);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.message).toBe("An internal server error occurred.");
    expect(body.error.data.applicationCode).toBe("SERVICE_UNAVAILABLE");
  });

  it("replaces the message and drops the details of a failure that is not exposed", async () => {
    const res = await call(queryUrl("hidden"));
    expect(res.status).toBe(409);
    const text = await res.text();
    expect(text).not.toContain(SECRET);
    const body = JSON.parse(text) as TrpcErrorBody;
    expect(body.error.message).toBe("Request failed");
    expect(body.error.data.applicationCode).toBe("HIDDEN");
    expect(body.error.data.details).toBeUndefined();
    expect(Object.keys(body.error.data)).not.toContain("details");
  });

  it("passes the details of an exposed failure", async () => {
    const body = await json<TrpcErrorBody>(await call(queryUrl("withDetails")));
    expect(body.error.data.details).toEqual({ name: ["Too short."] });
  });

  it("requires a user for protected procedures (401 without a session)", async () => {
    const res = await call(queryUrl("mine"));
    expect(res.status).toBe(401);
    expect((await json<TrpcErrorBody>(res)).error.data.code).toBe("UNAUTHORIZED");
  });

  it("never runs a mutation over GET (405)", async () => {
    const res = await call(queryUrl("write", { value: "x" }));
    expect(res.status).toBe(405);
    expect((await call(mutationRequest("write", { value: "x" }))).status).toBe(200);
  });
});

describe("internal exceptions", () => {
  it.each(["crash", "badOutput"])("turns %s into a fixed 500 without message, stack or cause, and logs no secret", async (procedure) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call(queryUrl(procedure));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("postgres://");
    const body = JSON.parse(text) as TrpcErrorBody;
    expect(body.error.message).toBe("An internal server error occurred.");
    expect(body.error.data.code).toBe("INTERNAL_SERVER_ERROR");
    expect(body.error.data.stack).toBeUndefined();
    expect(body.error.data.applicationCode).toBeUndefined();
    expect(body.error.data.details).toBeUndefined();
    expect(log).toHaveBeenCalled();
    for (const args of log.mock.calls) expect(JSON.stringify(args)).not.toContain(SECRET);
  });
});

describe("raw Hono routes", () => {
  it("turns an exception into the 500 envelope without its message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call(`${BASE}/raw/crash`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "INTERNAL_SERVER_ERROR", message: "An internal server error occurred." } });
    for (const args of log.mock.calls) expect(JSON.stringify(args)).not.toContain(SECRET);
  });

  it("maps an application failure to its status and code", async () => {
    const res = await call(`${BASE}/raw/application`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "RAW_CONFLICT", message: "Raw conflict." } });
  });

  it("hides the message of an unexposed or server-side failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hidden = await call(`${BASE}/raw/hidden`);
    expect(hidden.status).toBe(409);
    expect(await hidden.json()).toEqual({ error: { code: "RAW_HIDDEN", message: "An internal server error occurred." } });
    const down = await call(`${BASE}/raw/unavailable`);
    expect(down.status).toBe(503);
    expect(await down.text()).not.toContain(SECRET);
  });
});

describe("mapping tables", () => {
  it("gives every failure kind an HTTP status and a tRPC code", () => {
    const kinds: FailureKind[] = ["validation", "too_large", "unauthorized", "forbidden", "not_found", "conflict", "unavailable"];
    expect(Object.keys(statusOfFailure).sort()).toEqual([...kinds].sort());
    expect(kinds.map((k) => apiStatusToTrpcCode(statusOfFailure[k]))).toEqual([
      "BAD_REQUEST", "PAYLOAD_TOO_LARGE", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "INTERNAL_SERVER_ERROR",
    ]);
    expect(apiStatusToTrpcCode(418)).toBe("INTERNAL_SERVER_ERROR");
  });

  it("leaves errors that are not application failures unchanged", async () => {
    const { TRPCError } = await import("@trpc/server");
    const plain = new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: new Error("x") });
    expect(toTrpcFailure(plain)).toBe(plain);
    const notFoundError = new TRPCError({ code: "NOT_FOUND" });
    expect(toTrpcFailure(notFoundError)).toBe(notFoundError);
  });

  it("handleError never echoes an unknown error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = testApp();
    app.get("/raw/direct", (c) => handleError(new Error(SECRET), c));
    const res = await app.request(`${BASE}/raw/direct`, undefined, env);
    expect(await res.text()).not.toContain(SECRET);
  });
});
