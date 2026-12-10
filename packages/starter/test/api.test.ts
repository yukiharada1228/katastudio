// The API through the real Worker entry (wrangler.jsonc main) on workerd: health, a typed procedure, input
// validation and the edges of the tRPC endpoint (E09-02 AT03, test plan normal / edge).
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { isLoopbackHost } from "../packages/platform/http/loopback-host";
import { BASE, json, mutationRequest, queryUrl, type TrpcErrorBody } from "./helpers";

const fetchWorker = (input: string | Request, init?: RequestInit) => exports.default.fetch(input, init);

it("runs inside workerd (not Node)", () => {
  expect(navigator.userAgent).toBe("Cloudflare-Workers");
});

describe("health", () => {
  it("answers GET and HEAD with 200", async () => {
    const res = await fetchWorker(`${BASE}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { status: "ok" } });
    expect((await fetchWorker(`${BASE}/health`, { method: "HEAD" })).status).toBe(200);
  });
});

describe("system.echo (typed procedure)", () => {
  it("returns the validated output", async () => {
    const res = await fetchWorker(queryUrl("system.echo", { text: "こんにちは 😀" }));
    expect(res.status).toBe(200);
    const body = await json<{ result: { data: { text: string; length: number; at: string } } }>(res);
    expect(body.result.data.text).toBe("こんにちは 😀");
    expect(body.result.data.length).toBe(7);
    expect(Number.isNaN(Date.parse(body.result.data.at))).toBe(false);
  });

  it.each([
    ["empty text", { text: "" }, "text", "Text is required."],
    ["too long text", { text: "x".repeat(201) }, "text", "Text must be at most 200 characters."],
    ["NUL character", { text: "a\u0000b" }, "text", "Text must not contain NUL characters."],
    ["wrong type", { text: 1 }, "text", undefined],
    ["missing field", {}, "text", undefined],
  ])("rejects invalid input (%s) with 400 VALIDATION_ERROR", async (_name, input, field, message) => {
    const res = await fetchWorker(queryUrl("system.echo", input));
    expect(res.status).toBe(400);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.data.code).toBe("BAD_REQUEST");
    expect(body.error.data.httpStatus).toBe(400);
    expect(body.error.data.applicationCode).toBe("VALIDATION_ERROR");
    expect(Object.keys(body.error.data.details as object)).toEqual([field]);
    if (message) expect(body.error.message).toBe(message);
    expect(body.error.data.stack).toBeUndefined();
  });

  it("rejects a missing input with 400", async () => {
    const res = await fetchWorker(queryUrl("system.echo"));
    expect(res.status).toBe(400);
    expect((await json<TrpcErrorBody>(res)).error.data.applicationCode).toBe("VALIDATION_ERROR");
  });

  it("maps an application failure of the use-case to 400 with its code", async () => {
    const res = await fetchWorker(queryUrl("system.echo", { text: "   " }));
    expect(res.status).toBe(400);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.message).toBe("Text must not be blank.");
    expect(body.error.data.applicationCode).toBe("BLANK_TEXT");
  });
});

describe("edges of the tRPC endpoint", () => {
  it.each(["system.nope", "nope.echo", "system"])("answers an undefined procedure (%s) with 404 NOT_FOUND", async (path) => {
    const res = await fetchWorker(queryUrl(path, { text: "x" }));
    expect(res.status).toBe(404);
    const body = await json<TrpcErrorBody>(res);
    expect(body.error.data.code).toBe("NOT_FOUND");
    expect(body.error.data.stack).toBeUndefined();
  });

  it("refuses to run a query as a POST (405)", async () => {
    const res = await fetchWorker(mutationRequest("system.echo", { text: "x" }));
    expect(res.status).toBe(405);
  });

  it("refuses a body over 4 MiB with 413 before tRPC parses it", async () => {
    const res = await fetchWorker(mutationRequest("system.echo", { text: "x".repeat(4 * 1024 * 1024) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body must not exceed 4 MiB." } });
  });

  it("caps the batch size", async () => {
    const paths = Array.from({ length: 11 }, () => "system.echo").join(",");
    const input = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [String(i), { text: "x" }]));
    const res = await fetchWorker(`${BASE}/api/trpc/${paths}?batch=1&input=${encodeURIComponent(JSON.stringify(input))}`);
    expect(res.status).toBe(400);
    const ok = await fetchWorker(`${BASE}/api/trpc/system.echo,system.echo?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { text: "a" }, 1: { text: "b" } }))}`);
    expect(ok.status).toBe(200);
  });

  it("answers an unknown route with the JSON error envelope", async () => {
    const res = await fetchWorker(`${BASE}/api/unknown`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
  });
});

describe("Host header check (threat model T-28: DNS rebinding)", () => {
  it.each(["localhost", "localhost:8787", "LOCALHOST:5173", "app.localhost:5173", "127.0.0.1:8787", "127.0.0.1", "[::1]:5173", "[::1]", "10.0.0.5:8787"])(
    "accepts %s",
    async (host) => {
      expect(isLoopbackHost(host)).toBe(true);
      expect((await fetchWorker(`${BASE}/health`, { headers: { Host: host } })).status).toBe(200);
    },
  );

  it.each(["attacker.example", "attacker.example:8787", "localhost.attacker.example", "127.0.0.1.attacker.example", "localhost:8787@attacker", "[::1", "999.1.1.1"])(
    "negative: refuses %j with 403 on every route",
    async (host) => {
      expect(isLoopbackHost(host)).toBe(false);
      for (const url of [`${BASE}/health`, queryUrl("system.echo", { text: "hi" }), `${BASE}/no-such-route`]) {
        const res = await fetchWorker(url, { headers: { Host: host } });
        expect(res.status, url).toBe(403);
        expect(await res.json(), url).toEqual({ error: { code: "FORBIDDEN_HOST", message: "This server only answers requests addressed to localhost." } });
      }
    },
  );
});
