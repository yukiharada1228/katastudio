// React access to the API client and the session. Screens call the API only through TanStack Query hooks that use
// `useApi()`; no screen reaches a database, a server secret or a concrete repository (design §26.3).
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { ApiClient } from "./client";
import type { SessionStore } from "./session";

const ApiContext = createContext<ApiClient | null>(null);
const SessionContext = createContext<SessionStore | null>(null);

export function ApiProvider({ client, session, children }: { client: ApiClient; session: SessionStore; children: ReactNode }): ReactNode {
  return (
    <ApiContext value={client}>
      <SessionContext value={session}>{children}</SessionContext>
    </ApiContext>
  );
}

export function useApi(): ApiClient {
  const client = useContext(ApiContext);
  if (client === null) throw new Error("useApi() outside <ApiProvider>.");
  return client;
}

/** Whether this tab holds a Studio session. Turns false when the server answers UNAUTHORIZED. */
export function useHasSession(): boolean {
  const store = useContext(SessionContext);
  if (store === null) throw new Error("useHasSession() outside <ApiProvider>.");
  return useSyncExternalStore((listener) => store.subscribe(listener), () => store.get() !== null);
}
