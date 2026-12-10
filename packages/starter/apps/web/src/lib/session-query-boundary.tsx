// One TanStack Query cache per signed-in user. When the user id changes (sign-in, sign-out, another account in
// another tab), nothing below this component renders until the cache of the previous user has been emptied and a
// new QueryClient is in place, so no screen can show or reuse the previous user's data. The auth module (E33-01)
// passes the user id; without it every visitor is anonymous (`null`).
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { appQueryClient, replaceAppQueryClient } from "./query-client";

export interface SessionQueryBoundaryProps {
  /** Id of the signed-in user, `null` when anonymous. */
  readonly userId: string | null;
  readonly children: ReactNode;
  /** The client for the first user (tests pass their own). */
  readonly initialQueryClient?: QueryClient;
}

interface ActiveCache {
  readonly owner: string | null;
  readonly client: QueryClient;
}

export function SessionQueryBoundary({ userId, children, initialQueryClient = appQueryClient }: SessionQueryBoundaryProps): ReactNode {
  const [active, setActive] = useState<ActiveCache>(() => ({ owner: userId, client: initialQueryClient }));
  const ownerChanged = active.owner !== userId;

  useEffect(() => {
    if (!ownerChanged) return;
    // Emptying the old client is not enough on its own: a request of the previous user that is still running
    // settles into the client it started with. That client is therefore retired, and the new user gets a new one.
    active.client.clear();
    // The new client replaces the module-wide one (an external store), so it is created here, after the commit,
    // not during render; the boundary renders nothing in between (react-hooks/set-state-in-effect, E38-03).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActive({ owner: userId, client: replaceAppQueryClient() });
  }, [ownerChanged, active.client, userId]);

  if (ownerChanged) return null;
  return <QueryClientProvider client={active.client}>{children}</QueryClientProvider>;
}
