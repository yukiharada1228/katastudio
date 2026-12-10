// The fixture app's tRPC client and options proxy: apps/web/src/lib/trpc.ts of the starter, bound to this app's
// AppRouter (the booking module). The web layer knows the server only through this type import.
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { AppRouter } from "../../../api/src/router";
import { appQueryClient } from "./query-client";
import { createAppTrpcClient } from "./trpc-client";

export const appTrpcClient = createAppTrpcClient<AppRouter>();

export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: appTrpcClient,
  // `appQueryClient` is a live binding: the function reads the current client.
  queryClient: () => appQueryClient,
});
