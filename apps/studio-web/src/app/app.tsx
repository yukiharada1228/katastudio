// The providers of the Studio screens, in one place for the entry (src/main.tsx), the tests and Storybook:
// the Studio theme (studio-ui, ADR-043), TanStack Query (all server state), the API client and session, links of the
// design system routed through react-router, and the router.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { Link as RouterLink, RouterProvider, type createBrowserRouter } from "react-router";
import { LinkProvider } from "@astryxdesign/core/Link";
import { StudioTheme, type StudioColorMode } from "@katastudio/studio-ui";
import type { ApiClient } from "../api/client";
import { retryDelay, shouldRetry } from "../api/client";
import { ApiProvider } from "../api/context";
import type { SessionStore } from "../api/session";

export function createQueryClient(opts: { retry?: boolean } = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: opts.retry === false ? false : shouldRetry,
        retryDelay,
        // the list is local and small; refetch on focus keeps it current when the user returns from the terminal
        refetchOnWindowFocus: true,
        staleTime: 5_000,
      },
      // mutations are never retried automatically: the user resubmits, with the same idempotency key
      mutations: { retry: false },
    },
  });
}

/** Design-system links (Button href, Link) navigate inside the app instead of reloading the page. */
function AppLink({ href, ...rest }: Omit<ComponentProps<typeof RouterLink>, "to"> & { href: string }): ReactNode {
  return <RouterLink to={href} {...rest} />;
}

/** The design system's links as router links (also used by the stories). */
export function StudioLinks({ children }: { children: ReactNode }): ReactNode {
  return <LinkProvider component={AppLink}>{children}</LinkProvider>;
}

export interface StudioProvidersProps {
  readonly api: ApiClient;
  readonly session: SessionStore;
  readonly queryClient: QueryClient;
  readonly mode?: StudioColorMode;
  readonly children: ReactNode;
}

export function StudioProviders({ api, session, queryClient, mode = "system", children }: StudioProvidersProps): ReactNode {
  return (
    <StudioTheme mode={mode}>
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={api} session={session}>
          <StudioLinks>{children}</StudioLinks>
        </ApiProvider>
      </QueryClientProvider>
    </StudioTheme>
  );
}

export function StudioApp({ router, ...providers }: Omit<StudioProvidersProps, "children"> & { router: ReturnType<typeof createBrowserRouter> }): ReactNode {
  return (
    <StudioProviders {...providers}>
      <RouterProvider router={router} />
    </StudioProviders>
  );
}
