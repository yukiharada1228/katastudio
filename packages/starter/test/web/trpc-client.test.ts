// The tRPC client of the web base (apps/web/src/lib/trpc-client.ts, json-fetch.ts, api-error.ts): endpoint and
// headers, batch limit, 401 notification, non-JSON answers and the application error shape.
import { describe, expect, it, vi } from "vitest";
import { createAppRouter } from "../../apps/api/src/router";
import { getApiError } from "../../apps/web/src/lib/api-error";
import { ApiResponseError } from "../../apps/web/src/lib/json-fetch";
import { createAppTrpcClient, TRPC_MAX_BATCH_SIZE, TRPC_UNAUTHORIZED_EVENT } from "../../apps/web/src/lib/trpc-client";
import { TRPC_MAX_BATCH_SIZE as SERVER_MAX_BATCH_SIZE } from "../../packages/platform/trpc/transport-limits";

type AppRouter = ReturnType<typeof createAppRouter>;
type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ok = (text: string) => ({ result: { data: { text, at: "2026-12-10T00:00:00.000Z" } } });
const failure = (code: string, httpStatus: number, extra: Record<string, unknown> = {}) => ({
  error: { message: `${code} message`, code: -32000, data: { code, httpStatus, ...extra } },
});

function client(fetchFn: Fetch, onUnauthorized?: () => void) {
  return createAppTrpcClient<AppRouter>({ fetchFn, ...(onUnauthorized ? { onUnauthorized } : {}) });
}

describe("transport", () => {
  it("uses the same batch limit as the server", () => {
    expect(TRPC_MAX_BATCH_SIZE).toBe(SERVER_MAX_BATCH_SIZE);
  });

  it("calls the same-origin /api/trpc endpoint with the UI language and without cross-origin credentials", async () => {
    const fetchFn = vi.fn<Fetch>(() => Promise.resolve(json([ok("hi")])));
    await client(fetchFn).system.echo.query({ text: "hi" });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toMatch(/^\/api\/trpc\/system\.echo\?batch=1&input=/);
    expect(init?.credentials).toBe("same-origin");
    expect(new Headers(init?.headers).get("accept-language")).toBe("en");
  });

  it("uses the global fetch at request time when no fetch is given", async () => {
    const fetchFn = vi.fn<Fetch>(() => Promise.resolve(json([ok("x")])));
    const trpc = createAppTrpcClient<AppRouter>();
    vi.stubGlobal("fetch", fetchFn);
    await trpc.system.echo.query({ text: "x" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("edge: retries a read once after a transient non-JSON answer (502) and then succeeds", async () => {
    const fetchFn = vi
      .fn<Fetch>()
      .mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502, headers: { "content-type": "text/html" } }))
      .mockResolvedValueOnce(json([ok("again")]));
    expect(await client(fetchFn).system.echo.query({ text: "again" })).toMatchObject({ text: "again" });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("failure: a non-JSON answer becomes ApiResponseError without exposing the page", async () => {
    const page = "<html>secret upstream page canary-3b1d</html>";
    const fetchFn = vi.fn<Fetch>(() => Promise.resolve(new Response(page, { status: 500, headers: { "content-type": "text/html" } })));
    const error = await client(fetchFn).system.echo.query({ text: "x" }).catch((e: unknown) => e);
    expect((error as Error).cause).toBeInstanceOf(ApiResponseError);
    expect(JSON.stringify(error)).not.toContain("canary-3b1d");
    expect((error as Error).message).not.toContain("canary-3b1d");
  });
});

describe("401 notification (failure)", () => {
  it("notifies once for a 401 answer before the error reaches the caller", async () => {
    const order: string[] = [];
    const fetchFn = vi.fn<Fetch>(() => Promise.resolve(json([failure("UNAUTHORIZED", 401), failure("UNAUTHORIZED", 401)], 401)));
    const trpc = client(fetchFn, () => {
      order.push("notified");
    });
    const results = await Promise.allSettled([trpc.system.echo.query({ text: "a" }), trpc.system.echo.query({ text: "b" })]);
    order.push("rejected");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(order).toEqual(["notified", "rejected"]);
  });

  it("notifies for an UNAUTHORIZED procedure inside a mixed batch (HTTP 207)", async () => {
    const onUnauthorized = vi.fn();
    const fetchFn = vi.fn<Fetch>(() => Promise.resolve(json([ok("a"), failure("UNAUTHORIZED", 401)], 207)));
    const trpc = client(fetchFn, onUnauthorized);
    const results = await Promise.allSettled([trpc.system.echo.query({ text: "a" }), trpc.system.echo.query({ text: "b" })]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("dispatches the window event when no handler is given, and not for other errors", async () => {
    const listener = vi.fn();
    window.addEventListener(TRPC_UNAUTHORIZED_EVENT, listener);
    try {
      await client(() => Promise.resolve(json([failure("FORBIDDEN", 403)], 403))).system.echo.query({ text: "x" }).catch(() => undefined);
      await client(() => Promise.resolve(json([failure("BAD_REQUEST", 400), ok("y")], 207))).system.echo.query({ text: "x" }).catch(() => undefined);
      expect(listener).not.toHaveBeenCalled();
      await client(() => Promise.resolve(new Response("denied", { status: 401 }))).system.echo.query({ text: "x" }).catch(() => undefined);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(TRPC_UNAUTHORIZED_EVENT, listener);
    }
  });

  it("does not let a failing handler replace the original error", async () => {
    const trpc = client(() => Promise.resolve(json([failure("UNAUTHORIZED", 401)], 401)), () => {
      throw new Error("redirect failed");
    });
    const error = await trpc.system.echo.query({ text: "x" }).catch((e: unknown) => e);
    expect(getApiError(error)?.code).toBe("UNAUTHORIZED");
  });
});

describe("application errors", () => {
  it("reads the application code, details and params of the error contract", async () => {
    const fetchFn = () =>
      Promise.resolve(json([failure("BAD_REQUEST", 400, { applicationCode: "VALIDATION_ERROR", details: { text: ["Text must not be blank."] } })], 400));
    const error = await client(fetchFn).system.echo.query({ text: " " }).catch((e: unknown) => e);
    const apiError = getApiError(error);
    expect(apiError?.code).toBe("VALIDATION_ERROR");
    expect(apiError?.details).toEqual({ text: ["Text must not be blank."] });
    expect(getApiError(new Error("plain"))).toBeUndefined();
  });
});
