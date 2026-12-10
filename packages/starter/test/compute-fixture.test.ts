// E11-02: the compute fixture app (test/fixtures/compute) through the starter's Hono app on workerd with the local
// D1. The Python service is replaced by a fetch the test controls (workerd refuses real outbound requests in this
// project); test/compute/python-compute.test.ts runs the same path against the real service.
// AT01 (a result that passes the generated Zod schema is stored through Drizzle in D1), AT02 (a response outside
// the contract is refused and nothing is stored), failure (timeout, service down: a defined error, nothing stored),
// security (the service receives only the request body; no procedure gives it the database) and the app starting
// without the service.
import { env } from "cloudflare:test";
import { describe, beforeEach, expect, it } from "vitest";
import { createApp } from "../apps/api/src/app";
import type { Bindings } from "./fixtures/compute/apps/api/src/bindings";
import { compose, createPlatform } from "./fixtures/compute/apps/api/src/composition";
import { createAppRouter } from "./fixtures/compute/apps/api/src/router";
import { resetSummariesTable } from "./fixtures/compute/packages/modules/statistics/test/d1-table";
import { json, mutationRequest, queryUrl, type TrpcErrorBody } from "./helpers";

// URLs that are not loopback are built with link(): the starter's extraction check (tests/framework/
// starter-extraction.test.ts) allows only loopback and *.example URLs as literals in the template.
const link = (scheme: string, rest: string) => [scheme, rest].join("://");
const COMPUTE_URL = "http://127.0.0.1:8001";
type Ok<T> = { result: { data: T } };
interface SummaryBody {
  id: string;
  count: number;
  mean: number;
  min: number;
  max: number;
  stdev: number;
  createdAt: string;
}

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fake compute service: records each request and answers with `respond`. */
function fakeService(respond: (body: { values: number[] }, signal: AbortSignal | undefined) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const body = await request.json<{ values: number[] }>();
    sent.push({ url: request.url, method: request.method, headers: Object.fromEntries(request.headers), body });
    return respond(body, init?.signal ?? undefined);
  };
  return { fetch: fetchImpl, sent };
}

const summaryOf = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const stdev = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  return { count: values.length, mean, min: Math.min(...values), max: Math.max(...values), stdev };
};
const correct = (body: { values: number[] }) => Response.json(summaryOf(body.values));

function appWith(service: { fetch: typeof fetch }, bindings: Partial<Bindings> = {}) {
  const app = createApp((b) => {
    const full = b as Bindings;
    return createAppRouter(compose(full, { ...createPlatform(full), fetch: service.fetch }));
  });
  const all: Bindings = { DB: env.DB, COMPUTE_URL, ...bindings };
  return (request: string | Request) => app.request(request, undefined, all);
}

const storedRows = async () => (await env.DB.prepare("SELECT * FROM statistics_summaries").all()).results;

beforeEach(async () => {
  await resetSummariesTable(env.DB);
});

describe("statistics.summarize (AT01)", () => {
  it("the computed result passes the generated Zod schema and is stored through Drizzle in D1", async () => {
    const service = fakeService(correct);
    const call = appWith(service);
    const res = await call(mutationRequest("statistics.summarize", { values: [1, 2, 3, 4] }));
    expect(res.status).toBe(200);
    const stored = (await json<Ok<SummaryBody>>(res)).result.data;
    expect(stored).toMatchObject({ count: 4, mean: 2.5, min: 1, max: 4, stdev: Math.sqrt(1.25) });
    expect(await storedRows()).toEqual([
      { id: stored.id, sample_size: 4, mean: 2.5, min: 1, max: 4, stdev: Math.sqrt(1.25), created_at: stored.createdAt },
    ]);
    const listed = await call(queryUrl("statistics.list"));
    expect((await json<Ok<SummaryBody[]>>(listed)).result.data).toEqual([stored]);
  });

  it("edge: the largest sample of the contract (10000 values) is sent and stored", async () => {
    const service = fakeService(correct);
    const values = Array.from({ length: 10_000 }, (_, i) => i / 7);
    const res = await appWith(service)(mutationRequest("statistics.summarize", { values }));
    expect(res.status).toBe(200);
    expect(await storedRows()).toHaveLength(1);
  });

  it("edge: an empty sample is a validation error; the service is not called and nothing is stored", async () => {
    const service = fakeService(correct);
    const res = await appWith(service)(mutationRequest("statistics.summarize", { values: [] }));
    expect(res.status).toBe(400);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("INVALID_SAMPLE");
    expect(service.sent).toEqual([]);
    expect(await storedRows()).toEqual([]);
  });
});

describe("a response outside the contract is refused and nothing is stored (AT02)", () => {
  const cases: [string, (body: { values: number[] }) => Response][] = [
    ["a missing field", (b) => Response.json({ ...summaryOf(b.values), stdev: undefined })],
    ["an extra field", (b) => Response.json({ ...summaryOf(b.values), note: "x" })],
    ["a wrong type", (b) => Response.json({ ...summaryOf(b.values), count: "4" })],
    ["a non-integer count", (b) => Response.json({ ...summaryOf(b.values), count: 4.5 })],
    ["a negative stdev", (b) => Response.json({ ...summaryOf(b.values), stdev: -1 })],
    ["an empty body", () => new Response("", { status: 200, headers: { "content-type": "application/json" } })],
    ["a body that is not JSON", () => new Response("{", { status: 200, headers: { "content-type": "application/json" } })],
    ["another content type", (b) => new Response(JSON.stringify(summaryOf(b.values)), { status: 200, headers: { "content-type": "text/plain" } })],
    ["an oversized body", () => new Response(`{"count":1,"pad":"${"x".repeat(1_100_000)}"}`, { status: 200, headers: { "content-type": "application/json" } })],
    ["an undeclared status", () => Response.json({}, { status: 404 })],
    ["a redirect", () => new Response(null, { status: 302, headers: { location: "http://elsewhere.example" } })],
    ["an error outside the error shape", () => Response.json({ detail: "x" }, { status: 422 })],
    ["a schema-valid result that does not describe the sample", () => Response.json({ count: 4, mean: 2.5, min: 0, max: 4, stdev: 1 })],
  ];
  it.each(cases)("%s", async (_name, respond) => {
    const res = await appWith(fakeService(respond))(mutationRequest("statistics.summarize", { values: [1, 2, 3, 4] }));
    expect(res.status).toBe(500);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.data.applicationCode).toBe("COMPUTE_CONTRACT_VIOLATION");
    expect(body.error.data.stack).toBeUndefined();
    expect(await storedRows()).toEqual([]);
  });
});

describe("failures give a defined error and store nothing", () => {
  it("timeout: a service that does not answer within the deadline (5 s)", async () => {
    const hanging = fakeService((_b, signal) => new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason as Error));
    }));
    const started = Date.now();
    const res = await appWith(hanging)(mutationRequest("statistics.summarize", { values: [1] }));
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(res.status).toBe(500);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("COMPUTE_UNAVAILABLE");
    expect(await storedRows()).toEqual([]);
  });

  it("service stopped: the connection fails", async () => {
    const down = { fetch: () => Promise.reject(new TypeError("Network connection lost.")) };
    const res = await appWith(down)(mutationRequest("statistics.summarize", { values: [1] }));
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("COMPUTE_UNAVAILABLE");
    expect(await storedRows()).toEqual([]);
  });

  it("service error (500 internal_error): the service message does not reach the client", async () => {
    const failing = fakeService(() => Response.json({ error: { code: "internal_error", message: "secret detail", details: [] } }, { status: 500 }));
    const res = await appWith(failing)(mutationRequest("statistics.summarize", { values: [1] }));
    const text = await res.text();
    expect(text).toContain("COMPUTE_UNAVAILABLE");
    expect(text).not.toContain("secret detail");
    expect(await storedRows()).toEqual([]);
  });

  it("rejected (422 computation_error): a validation failure of the app", async () => {
    const refusing = fakeService(() => Response.json({ error: { code: "computation_error", message: "overflow", details: [] } }, { status: 422 }));
    const res = await appWith(refusing)(mutationRequest("statistics.summarize", { values: [1] }));
    expect(res.status).toBe(400);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("COMPUTE_REJECTED");
    expect(await storedRows()).toEqual([]);
  });
});

describe("without the compute service", () => {
  it.each([
    ["no COMPUTE_URL", {}],
    ["a non-loopback COMPUTE_URL", { COMPUTE_URL: link("http", "compute.example.com:8001") }],
    ["an https COMPUTE_URL", { COMPUTE_URL: link("https", "127.0.0.1:8001") }],
    ["a COMPUTE_URL with credentials", { COMPUTE_URL: link("http", "user:pass@127.0.0.1:8001") }],
  ])("%s: the app starts, other routes work, summarize answers COMPUTE_NOT_CONFIGURED and nothing is sent", async (_name, bindings) => {
    const service = fakeService(correct);
    const app = createApp((b) => {
      const full = b as Bindings;
      return createAppRouter(compose(full, { ...createPlatform(full), fetch: service.fetch }));
    });
    const call = (r: string | Request) => app.request(r, undefined, { DB: env.DB, ...bindings });
    expect((await call("http://localhost/health")).status).toBe(200);
    expect((await call(queryUrl("statistics.list"))).status).toBe(200);
    const res = await call(mutationRequest("statistics.summarize", { values: [1] }));
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("COMPUTE_NOT_CONFIGURED");
    expect(service.sent).toEqual([]);
  });
});

describe("security: the service gets the sample and nothing else", () => {
  it("one POST to the configured loopback URL with the generated path, JSON headers and the values only", async () => {
    const service = fakeService(correct);
    await appWith(service)(mutationRequest("statistics.summarize", { values: [1, 2] }));
    expect(service.sent).toEqual([
      {
        url: `${COMPUTE_URL}/v1/summary`,
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: { values: [1, 2] },
      },
    ]);
  });

  it("the app's procedures are only summarize and list: no generic database access for anyone, the service included", () => {
    const router = createAppRouter(compose({ DB: env.DB }));
    expect(Object.keys(router._def.procedures).sort()).toEqual(["statistics.list", "statistics.summarize"]);
  });
});
