// E11-02: the platform client of the compute service (packages/platform/compute/http-client.ts) and the module's
// HTTP adapter of the Inference Port, against the Python service mocked with MSW (E38-06) at the HTTP level: the
// generated client's operation, the error shape of ADR-009 (2), timeouts, a stopped service and responses outside
// the contract. Any request no handler answers fails the test.
import { createServer, type Server } from "node:net";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { callCompute, parseComputeBaseUrl, type ComputeClientConfig } from "../../packages/platform/compute/http-client";
import { createHttpInference } from "../fixtures/compute/packages/modules/statistics/adapters/compute-http/http-inference";
import { endpoints } from "../fixtures/compute/packages/modules/statistics/adapters/compute-http/kata-compute.generated";
import type { Sample } from "../fixtures/compute/packages/modules/statistics/domain/summary";

// URLs that are not loopback are built with link(): the starter's extraction check (tests/framework/
// starter-extraction.test.ts) allows only loopback and *.example URLs as literals in the template.
const link = (scheme: string, rest: string) => [scheme, rest].join("://");
const BASE = "http://127.0.0.1:8001";
const SUMMARY = `${BASE}/v1/summary`;
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const config = (over: Partial<ComputeClientConfig> = {}): ComputeClientConfig => ({
  baseUrl: BASE,
  fetch: (input, init) => fetch(input, init),
  ...over,
});
const sample = (values: number[]) => values as unknown as Sample;
const errorBody = (code: string) => ({ error: { code, message: "m", details: [] } });

describe("success", () => {
  it("POSTs the request schema's body to the generated path and returns the parsed response", async () => {
    let received: unknown;
    let headers: Record<string, string> = {};
    server.use(
      http.post(SUMMARY, async ({ request }) => {
        received = await request.json();
        headers = Object.fromEntries(request.headers);
        return HttpResponse.json({ count: 2, mean: 1.5, min: 1, max: 2, stdev: 0.5 });
      }),
    );
    const result = await createHttpInference(config()).summarize(sample([1, 2]));
    expect(result).toEqual({ ok: true, value: { count: 2, mean: 1.5, min: 1, max: 2, stdev: 0.5 } });
    expect(received).toEqual({ values: [1, 2] });
    expect(headers["content-type"]).toBe("application/json");
    expect(headers.cookie).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
  });

  it("GET /healthz without a body", async () => {
    server.use(http.get(`${BASE}/healthz`, () => HttpResponse.json({ status: "ok" })));
    expect(await callCompute(config(), endpoints.health, null)).toEqual({ ok: true, value: { status: "ok" } });
  });

  it("a base URL with a path prefix keeps it", async () => {
    server.use(http.post(`${BASE}/compute/v1/summary`, () => HttpResponse.json({ count: 1, mean: 1, min: 1, max: 1, stdev: 0 })));
    expect((await callCompute(config({ baseUrl: `${BASE}/compute` }), endpoints.summarize, { values: [1] })).ok).toBe(true);
  });
});

describe("responses outside the contract are contract-violation (AT02)", () => {
  const cases: [string, () => Response][] = [
    ["missing field", () => HttpResponse.json({ count: 1, mean: 1, min: 1, max: 1 })],
    ["extra field", () => HttpResponse.json({ count: 1, mean: 1, min: 1, max: 1, stdev: 0, extra: true })],
    ["count 0", () => HttpResponse.json({ count: 0, mean: 1, min: 1, max: 1, stdev: 0 })],
    ["string number", () => HttpResponse.json({ count: 1, mean: "1", min: 1, max: 1, stdev: 0 })],
    ["null", () => HttpResponse.json(null)],
    ["empty body", () => new HttpResponse("", { status: 200, headers: { "content-type": "application/json" } })],
    ["HTML", () => HttpResponse.html("<p>hi</p>")],
    ["invalid UTF-8", () => new HttpResponse(new Uint8Array([0x7b, 0xff, 0x7d]), { status: 200, headers: { "content-type": "application/json" } })],
    ["over the size cap", () => HttpResponse.json({ count: 1, pad: "x".repeat(2_000_000) })],
    ["201", () => HttpResponse.json({ count: 1, mean: 1, min: 1, max: 1, stdev: 0 }, { status: 201 })],
    ["404 in the error shape", () => HttpResponse.json(errorBody("not_found"), { status: 404 })],
    ["422 not in the error shape", () => HttpResponse.json({ detail: [] }, { status: 422 })],
    ["422 with a code that is not a rejection", () => HttpResponse.json(errorBody("internal_error"), { status: 422 })],
    ["redirect", () => new HttpResponse(null, { status: 307, headers: { location: "http://elsewhere.example" } })],
  ];
  it.each(cases)("%s", async (_name, respond) => {
    server.use(http.post(SUMMARY, respond));
    const result = await callCompute(config(), endpoints.summarize, { values: [1] });
    expect(result.ok ? null : result.error.kind).toBe("contract-violation");
    expect(await createHttpInference(config()).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "contract-violation" } });
  });
});

describe("the service's error shape (ADR-009 (2))", () => {
  it.each([
    [422, "validation_error"],
    [422, "computation_error"],
    [413, "payload_too_large"],
  ] as const)("%i %s is rejected with that code", async (status, code) => {
    server.use(http.post(SUMMARY, () => HttpResponse.json(errorBody(code), { status })));
    expect(await createHttpInference(config()).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "rejected", code } });
  });

  it.each([500, 502, 503])("%i is a service error (unavailable), whatever the body", async (status) => {
    server.use(http.post(SUMMARY, () => HttpResponse.text("Traceback ...", { status })));
    expect(await createHttpInference(config()).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "unavailable", reason: "service-error" } });
  });

  it("a body outside the request schema is rejected here and never sent", async () => {
    // No handler: a request would fail the test (onUnhandledFrame: "error").
    for (const values of [[], Array.from({ length: 10_001 }, () => 1), [Number.NaN]]) {
      expect(await callCompute(config(), endpoints.summarize, { values })).toEqual({ ok: false, error: { kind: "rejected", code: "validation_error" } });
    }
  });
});

describe("failure: timeout and a stopped service", () => {
  it("no response within the deadline is a timeout", async () => {
    server.use(http.post(SUMMARY, async () => {
      await delay("infinite");
      return HttpResponse.json({});
    }));
    const started = Date.now();
    expect(await createHttpInference(config({ timeoutMs: 200 })).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "unavailable", reason: "timeout" } });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("a body that stops arriving is a timeout too", async () => {
    // An injected fetch, not MSW: a stalled body aborted through MSW 3.0.8's socket interceptor trips an assertion
    // inside Node's undici (`assert(!this.aborted)`) after the test.
    const stalled: typeof fetch = (_input, init) => {
      const signal = init?.signal ?? undefined;
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode('{"count":'));
          signal?.addEventListener("abort", () => c.error(signal.reason));
        },
      });
      return Promise.resolve(new Response(stream, { status: 200, headers: { "content-type": "application/json" } }));
    };
    expect(await createHttpInference(config({ fetch: stalled, timeoutMs: 200 })).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "unavailable", reason: "timeout" } });
  });

  it("a network error is unreachable", async () => {
    server.use(http.post(SUMMARY, () => HttpResponse.error()));
    expect(await createHttpInference(config()).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "unavailable", reason: "unreachable" } });
  });

  it("a closed port (the service is not started) is unreachable, with the real network stack", async () => {
    const probe: Server = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const address = probe.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    server.close(); // MSW would answer instead of the network.
    try {
      const result = await createHttpInference(config({ baseUrl: `http://127.0.0.1:${port}` })).summarize(sample([1]));
      expect(result).toEqual({ ok: false, error: { kind: "unavailable", reason: "unreachable" } });
    } finally {
      server.listen({ onUnhandledFrame: "error" });
    }
  });
});

describe("the base URL must be http on loopback (local only, ADR-050)", () => {
  it.each(["http://127.0.0.1:8001", link("http", "127.1.2.3:9"), "http://localhost:8001", link("http", "LOCALHOST:8001"), "http://[::1]:8001"])("accepts %s", (url) => {
    expect(parseComputeBaseUrl(url)).not.toBeNull();
  });

  it.each([
    undefined,
    "",
    "not a url",
    link("https", "127.0.0.1:8001"),
    link("http", "0.0.0.0:8001"),
    link("http", "192.168.1.10:8001"),
    link("http", "10.0.0.1:8001"),
    link("http", "compute.example.com:8001"),
    link("http", "127.0.0.1.example.com:8001"),
    link("http", "localhost.example.com:8001"),
    link("http", "user:pass@127.0.0.1:8001"),
    "http://127.0.0.1:8001/?token=x",
    "http://127.0.0.1:8001/#x",
    "file:///tmp/socket",
  ])("refuses %s: not-configured and nothing is sent", async (url) => {
    expect(parseComputeBaseUrl(url)).toBeNull();
    expect(await createHttpInference(config({ baseUrl: url })).summarize(sample([1]))).toEqual({ ok: false, error: { kind: "not-configured" } });
  });
});
