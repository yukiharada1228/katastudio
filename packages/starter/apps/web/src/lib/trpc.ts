// The app's tRPC client and the TanStack Query options proxy. The web layer knows the server only through the
// AppRouter type (ADR-041, `arch/dep/web-type-only`): the import below is erased at build time.
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { AppRouter } from "../../../api/src/router";
import { appQueryClient } from "./query-client";
import { createAppTrpcClient } from "./trpc-client";

export const appTrpcClient = createAppTrpcClient<AppRouter>();

// The proxy resolves the active cache each time it builds options: SessionQueryBoundary replaces it when the
// signed-in user changes.
export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: appTrpcClient,
  // `appQueryClient` is a live binding: the function reads the current client.
  queryClient: () => appQueryClient,
});
