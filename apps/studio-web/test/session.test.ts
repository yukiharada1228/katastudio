// The browser side of the Studio session (docs/spikes/E40-03.md): the launch token leaves the address at once, is
// exchanged with a header, and the session is kept in memory and sessionStorage only, never in localStorage or a URL.
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import {
  LAUNCH_EXCHANGE_PATH,
  LAUNCH_HEADER,
  SESSION_STORAGE_KEY,
  bootstrapSession,
  createSessionStore,
  exchangeLaunchToken,
  takeLaunchToken,
} from "../src/api/session";
import { STUDIO, installHarness, requests, server } from "./harness";

installHarness();

const TOKEN = "launch-token-ABCDEFGHIJKLMNOP0123456789";
const SESSION = "session-abcdefghijklmnop0123456789";

function fakeLocation(hash: string) {
  return { hash, pathname: "/", search: "?x=1" };
}

describe("launch token", () => {
  it("is taken from the fragment and removed from the address (replaceState, no new history entry)", () => {
    const history = { state: { k: 1 }, replaceState: vi.fn() };
    expect(takeLaunchToken(fakeLocation(`#launch=${TOKEN}`), history)).toBe(TOKEN);
    expect(history.replaceState).toHaveBeenCalledWith({ k: 1 }, "", "/?x=1");
  });

  it("an address without a launch token is left as it is", () => {
    const history = { state: null, replaceState: vi.fn() };
    expect(takeLaunchToken(fakeLocation(""), history)).toBeNull();
    expect(takeLaunchToken(fakeLocation("#section"), history)).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it("a malformed token is still removed from the address, and not used", () => {
    const history = { state: null, replaceState: vi.fn() };
    expect(takeLaunchToken(fakeLocation("#launch=short"), history)).toBeNull();
    expect(history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("is exchanged once with the X-Kata-Launch header (not in the URL, no cookies)", async () => {
    server.use(
      http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, ({ request }) =>
        request.headers.get(LAUNCH_HEADER) === TOKEN ? HttpResponse.json({ session: SESSION }) : HttpResponse.json({}, { status: 401 }),
      ),
    );
    expect(await exchangeLaunchToken(STUDIO, TOKEN)).toBe(SESSION);
    const [req] = requests;
    expect(req?.url).toBe(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`);
    expect(req?.url).not.toContain(TOKEN);
    expect(req?.headers.get("cookie")).toBeNull();
  });

  it("a refused or malformed exchange gives no session", async () => {
    server.use(http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, () => HttpResponse.json({ error: "expired" }, { status: 401 })));
    expect(await exchangeLaunchToken(STUDIO, TOKEN)).toBeNull();
    server.use(http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, () => HttpResponse.json({ session: "x" })));
    expect(await exchangeLaunchToken(STUDIO, TOKEN)).toBeNull();
    server.use(http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, () => HttpResponse.error()));
    expect(await exchangeLaunchToken(STUDIO, TOKEN)).toBeNull();
  });
});

describe("session storage", () => {
  it("keeps the session in sessionStorage, never in localStorage, and clears it", () => {
    const setLocal = vi.spyOn(Storage.prototype, "setItem");
    const store = createSessionStore(sessionStorage);
    store.set(SESSION);
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBe(SESSION);
    expect(localStorage.length).toBe(0);
    for (const call of setLocal.mock.contexts) expect(call).toBe(sessionStorage);
    expect(createSessionStore(sessionStorage).get()).toBe(SESSION);
    store.clear();
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    setLocal.mockRestore();
  });

  it("works in memory when storage throws (private mode)", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    } as unknown as Storage;
    const store = createSessionStore(broken);
    expect(store.get()).toBeNull();
    store.set(SESSION);
    expect(store.get()).toBe(SESSION);
  });

  it("notifies subscribers on set and clear", () => {
    const store = createSessionStore(null);
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.set(SESSION);
    store.clear();
    off();
    store.set(SESSION);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("bootstrap", () => {
  it("a new launch token replaces the stored session of the tab", async () => {
    server.use(http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, () => HttpResponse.json({ session: SESSION })));
    const store = createSessionStore(sessionStorage);
    store.set("session-old-0000000000000000");
    const history = { state: null, replaceState: vi.fn() };
    expect(await bootstrapSession({ baseUrl: STUDIO, location: fakeLocation(`#launch=${TOKEN}`), history, store })).toBe(SESSION);
    expect(store.get()).toBe(SESSION);
    expect(localStorage.length).toBe(0);
  });

  it("a refused launch token leaves no session (not the old one either)", async () => {
    server.use(http.post(`${STUDIO}${LAUNCH_EXCHANGE_PATH}`, () => HttpResponse.json({}, { status: 401 })));
    const store = createSessionStore(sessionStorage);
    store.set("session-old-0000000000000000");
    const history = { state: null, replaceState: vi.fn() };
    expect(await bootstrapSession({ baseUrl: STUDIO, location: fakeLocation(`#launch=${TOKEN}`), history, store })).toBeNull();
    expect(store.get()).toBeNull();
  });

  it("without a launch token, the tab's stored session is used and nothing is requested", async () => {
    const store = createSessionStore(sessionStorage);
    store.set(SESSION);
    const history = { state: null, replaceState: vi.fn() };
    expect(await bootstrapSession({ baseUrl: STUDIO, location: fakeLocation(""), history, store })).toBe(SESSION);
    expect(requests).toEqual([]);
  });
});
