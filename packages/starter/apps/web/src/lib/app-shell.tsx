// What every screen runs inside, below the router: the per-user query cache, the 401 navigation and the route
// table. React Router runs in declarative mode (a <BrowserRouter> or <MemoryRouter> above this component); the
// routes are a static table (routes.tsx, docs/framework/conventions.md C1) rendered with useRoutes.
import type { ReactNode } from "react";
import { useRoutes, type RouteObject } from "react-router";
import { SessionQueryBoundary } from "./session-query-boundary";
import { useUnauthorizedNavigation } from "./use-unauthorized-navigation";

export interface AppShellProps {
  readonly routes: RouteObject[];
  /** Id of the signed-in user, `null` when anonymous (the auth module provides it). */
  readonly userId?: string | null;
  /** Where a 401 from the API leads; undefined while the app has no sign-in screen. */
  readonly signInPath?: string | undefined;
}

function Routes({ routes, signInPath }: Pick<AppShellProps, "routes" | "signInPath">): ReactNode {
  useUnauthorizedNavigation(signInPath);
  return useRoutes(routes);
}

export function AppShell({ routes, userId = null, signInPath }: AppShellProps): ReactNode {
  return (
    <SessionQueryBoundary userId={userId}>
      <Routes routes={routes} signInPath={signInPath} />
    </SessionQueryBoundary>
  );
}
