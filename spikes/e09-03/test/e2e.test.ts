// End to end on workerd + local D1: Better Auth (Drizzle adapter, transaction:false) sign-up/sign-in/
// session -> tRPC router -> handler -> use-case -> D1 repository, and the CRUD lifecycle of the
// extracted context's data. No network: outbound requests are refused and must stay at 0.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker } from "./worker-fixture";

type Worker = Awaited<ReturnType<typeof startWorker>>;
let w: Worker;
const json = { "content-type": "application/json", origin: "http://127.0.0.1" };
const EMAIL = "spike-user@example.test";
const PASSWORD = "correct-horse-battery-staple";
const PLAINTEXT = "plaintext-search-api-key-for-test";

beforeAll(async () => { w = await startWorker(); });
afterAll(async () => { await w?.dispose(); });

const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function trpc(cookie: string | null, kind: "query" | "mutation", path: string, input?: unknown) {
  const headers: Record<string, string> = { ...json, ...(cookie ? { cookie } : {}) };
  const res = kind === "query"
    ? await w.fetch(`/api/trpc/${path}`, { headers })
    : await w.fetch(`/api/trpc/${path}`, { method: "POST", headers, body: JSON.stringify(input ?? null) });
  return { status: res.status, body: await res.json() as { result?: { data: unknown }; error?: { data?: { code?: string } } } };
}
const rows = async (sql: string, ...params: unknown[]) => (await w.database.prepare(sql).bind(...params).all()).results;

describe("Better Auth on D1 (Drizzle adapter, transaction:false)", () => {
  let cookie = "";
  it("signs up with email+password: user, account (hashed password) and session rows are created", async () => {
    const res = await w.fetch("/api/auth/sign-up/email", {
      method: "POST", headers: json, body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Spike" }),
    });
    expect(res.status).toBe(200);
    cookie = cookieOf(res);
    expect(cookie).toContain("better-auth.session_token=");
    const [user] = await rows("SELECT id, email, created_at FROM users WHERE email = ?", EMAIL);
    expect(user).toMatchObject({ email: EMAIL });
    expect(String((user as { created_at: string }).created_at)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const [account] = await rows("SELECT provider_id, password FROM account WHERE user_id = ?", (user as { id: string }).id);
    expect(account).toMatchObject({ provider_id: "credential" });
    expect((account as { password: string }).password).not.toContain(PASSWORD);
    expect(await rows("SELECT id FROM session WHERE user_id = ?", (user as { id: string }).id)).toHaveLength(1);
  });

  it("rejects a duplicate sign-up and a wrong password", async () => {
    const dup = await w.fetch("/api/auth/sign-up/email", {
      method: "POST", headers: json, body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Again" }),
    });
    expect(dup.status).toBe(422);
    const bad = await w.fetch("/api/auth/sign-in/email", {
      method: "POST", headers: json, body: JSON.stringify({ email: EMAIL, password: "wrong-password-123" }),
    });
    expect(bad.status).toBe(401);
  });

  it("signs in and resolves the cookie session", async () => {
    const res = await w.fetch("/api/auth/sign-in/email", {
      method: "POST", headers: json, body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    cookie = cookieOf(res);
    const session = await (await w.fetch("/api/auth/get-session", { headers: { cookie } })).json() as { user: { email: string } };
    expect(session.user.email).toBe(EMAIL);
  });

  it("tRPC: unauthenticated calls are rejected with UNAUTHORIZED", async () => {
    const r = await trpc(null, "query", "account.searchApiKeyStatus");
    expect(r.status).toBe(401);
    expect(r.body.error?.data?.code).toBe("UNAUTHORIZED");
  });

  it("tRPC: create / read / update / delete of the user's credential through use-case and D1 repository", async () => {
    expect((await trpc(cookie, "query", "account.searchApiKeyStatus")).body.result?.data).toEqual({ has_api_key: false });
    // create
    expect((await trpc(cookie, "mutation", "account.saveSearchApiKey", { apiKey: PLAINTEXT })).body.result?.data).toEqual({ success: true });
    // read
    expect((await trpc(cookie, "query", "account.searchApiKeyStatus")).body.result?.data).toEqual({ has_api_key: true });
    const [stored1] = await rows("SELECT searchapi_api_key_encrypted AS v FROM users WHERE email = ?", EMAIL) as { v: string }[];
    expect(stored1!.v).toMatch(/^v1\./);
    expect(stored1!.v).not.toContain(PLAINTEXT);
    // update (replace)
    expect((await trpc(cookie, "mutation", "account.saveSearchApiKey", { apiKey: "replacement-key" })).status).toBe(200);
    const [stored2] = await rows("SELECT searchapi_api_key_encrypted AS v FROM users WHERE email = ?", EMAIL) as { v: string }[];
    expect(stored2!.v).not.toBe(stored1!.v);
    // delete
    expect((await trpc(cookie, "mutation", "account.deleteSearchApiKey")).body.result?.data).toEqual({ success: true });
    expect((await trpc(cookie, "query", "account.searchApiKeyStatus")).body.result?.data).toEqual({ has_api_key: false });
  });

  it("tRPC: input validation error is mapped (BAD_REQUEST / VALIDATION_ERROR)", async () => {
    const r = await trpc(cookie, "mutation", "account.saveSearchApiKey", { apiKey: "" });
    expect(r.status).toBe(400);
    expect(r.body.error?.data).toMatchObject({ code: "BAD_REQUEST", applicationCode: "VALIDATION_ERROR" });
  });

  it("deletes the user through Better Auth; FK ON DELETE CASCADE removes account and session rows", async () => {
    const res = await w.fetch("/api/auth/delete-user", {
      method: "POST", headers: { ...json, cookie }, body: JSON.stringify({ password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    expect(await rows("SELECT id FROM users WHERE email = ?", EMAIL)).toHaveLength(0);
    expect(await rows("SELECT id FROM account")).toHaveLength(0);
    expect(await rows("SELECT id FROM session")).toHaveLength(0);
  });

  it("made no outbound network requests (Better Auth telemetry off, no external calls)", () => {
    expect(w.outboundRequests()).toBe(0);
  });
});
