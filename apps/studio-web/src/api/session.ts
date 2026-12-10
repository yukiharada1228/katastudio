// The Studio session in the browser (ADR-050; ADR-036/ADR-003 as decided in docs/spikes/E40-03.md):
//
// - There is no login. Each start of Studio opens `<studio origin>/#launch=<token>` with a one-time launch token in
//   the fragment (never sent to a server, never in a Referer). The screens read it once and remove it from the
//   address and history at once (`history.replaceState`).
// - The token is exchanged once for a session with the `X-Kata-Launch` header. The session is sent as
//   `Authorization: Bearer <session>`; there are no cookies.
// - The session is kept in memory and in sessionStorage (per tab, gone with the tab; E40-03 T-05), never in
//   localStorage, a cookie or the URL. The launch token is kept nowhere.
//
// The exchange endpoint and its response belong to the Studio local server (E19-01) and are not part of the
// management API contract. `LAUNCH_EXCHANGE_PATH` and the `{ session }` response follow the E40-03 spike design and
// are provisional until E19-01 fixes them.
import { z } from "zod";

export const LAUNCH_FRAGMENT_KEY = "launch";
export const LAUNCH_HEADER = "x-kata-launch";
export const LAUNCH_EXCHANGE_PATH = "/api/session";
/** sessionStorage key of the session. */
export const SESSION_STORAGE_KEY = "katastudio.session";

const TOKEN = /^[A-Za-z0-9_-]{16,256}$/;
const SessionResponseSchema = z.strictObject({ session: z.string().regex(TOKEN) });

/**
 * Takes the launch token out of the address: returns it and replaces the history entry with the same path and query
 * without the fragment, so the token is not left in the address bar, the history or a bookmark.
 */
export function takeLaunchToken(loc: Pick<Location, "hash" | "pathname" | "search">, history: Pick<History, "replaceState" | "state">): string | null {
  if (!loc.hash.startsWith("#")) return null;
  const params = new URLSearchParams(loc.hash.slice(1));
  if (!params.has(LAUNCH_FRAGMENT_KEY)) return null;
  const token = params.get(LAUNCH_FRAGMENT_KEY) ?? "";
  history.replaceState(history.state, "", `${loc.pathname}${loc.search}`);
  return TOKEN.test(token) ? token : null;
}

export interface SessionStore {
  get(): string | null;
  set(session: string): void;
  clear(): void;
  /** For React (useSyncExternalStore): called after every set/clear. */
  subscribe(listener: () => void): () => void;
}

/** Memory first; sessionStorage so that a reload of the same tab keeps the session. Storage errors are ignored. */
export function createSessionStore(storage: Storage | null): SessionStore {
  let current: string | null = null;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const l of listeners) l();
  };
  try {
    const saved = storage?.getItem(SESSION_STORAGE_KEY) ?? null;
    current = saved !== null && TOKEN.test(saved) ? saved : null;
  } catch {
    current = null;
  }
  return {
    get: () => current,
    set(session) {
      current = session;
      try {
        storage?.setItem(SESSION_STORAGE_KEY, session);
      } catch {
        // private mode or storage disabled: the session lives in memory for this page only
      }
      notify();
    },
    clear() {
      current = null;
      try {
        storage?.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // as above
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Exchanges a launch token for a session; null when the server refuses it (used, expired, of another start). */
export async function exchangeLaunchToken(baseUrl: string, token: string, doFetch: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await doFetch(new URL(LAUNCH_EXCHANGE_PATH, baseUrl), {
      method: "POST",
      headers: { [LAUNCH_HEADER]: token, accept: "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) return null;
    const parsed = SessionResponseSchema.safeParse(await res.json());
    return parsed.success ? parsed.data.session : null;
  } catch {
    return null;
  }
}

/**
 * On start: a launch token in the address replaces any stored session (a new start of Studio); without one, the
 * stored session of this tab is used. Returns the session, or null (the screens then show how to reopen Studio).
 */
export async function bootstrapSession(opts: {
  readonly baseUrl: string;
  readonly location: Pick<Location, "hash" | "pathname" | "search">;
  readonly history: Pick<History, "replaceState" | "state">;
  readonly store: SessionStore;
  readonly fetch?: typeof fetch;
}): Promise<string | null> {
  const token = takeLaunchToken(opts.location, opts.history);
  if (token === null) return opts.store.get();
  opts.store.clear();
  const session = await exchangeLaunchToken(opts.baseUrl, token, opts.fetch);
  if (session !== null) opts.store.set(session);
  return session;
}
