// Hono assembly of the API: health, the tRPC endpoint and the error contract. Module operations are tRPC
// procedures; raw HTTP routes are reserved for protocol-specific transports.
import { trpcServer } from "@hono/trpc-server";
import type { AnyTRPCRouter } from "@trpc/server";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { handleError, handleNotFound, logInternalError } from "../../../packages/platform/http/error-handler";
import { errorBody } from "../../../packages/platform/http/errors";
import { loopbackHostOnly } from "../../../packages/platform/http/loopback-host";
import type { TrpcContext } from "../../../packages/platform/trpc/context";
import { TRPC_MAX_BATCH_SIZE } from "../../../packages/platform/trpc/transport-limits";
import type { AppEnv, Bindings } from "./bindings";
import { compose } from "./composition";
import { createAppRouter } from "./router";

export const TRPC_ENDPOINT = "/api/trpc";
export const MAX_TRPC_BODY_BYTES = 4 * 1024 * 1024;

export type RouterFactory = (env: Bindings) => AnyTRPCRouter;

const defaultRouter: RouterFactory = (env) => createAppRouter(compose(env));

export function createApp(createRouter: RouterFactory = defaultRouter) {
  const app = new Hono<AppEnv>();
  app.onError(handleError);
  app.notFound(handleNotFound);
  // Before every route: only requests addressed to this machine (DNS rebinding, threat model T-28).
  app.use("*", loopbackHostOnly());

  app.get("/health", (c) => c.json({ data: { status: "ok" } }));

  // Bound request bodies before tRPC parses them.
  app.use(`${TRPC_ENDPOINT}/*`, bodyLimit({
    maxSize: MAX_TRPC_BODY_BYTES,
    onError: (c) => c.json(errorBody("PAYLOAD_TOO_LARGE", "Request body must not exceed 4 MiB."), 413),
  }));
  // The router is composed per request from the request's bindings (the composition root runs no query).
  app.use(`${TRPC_ENDPOINT}/*`, (c: Context<AppEnv, string>, next) => {
    const handle: MiddlewareHandler<AppEnv> = trpcServer({
      endpoint: TRPC_ENDPOINT,
      router: createRouter(c.env),
      maxBatchSize: TRPC_MAX_BATCH_SIZE,
      // The auth module (E33-01) resolves the session here; without it every request is anonymous.
      createContext: (): TrpcContext => ({ userId: null }),
      onError: ({ error, path, type }) => {
        // Client errors are part of the contract; only internal failures are logged (without their message).
        if (error.code === "INTERNAL_SERVER_ERROR") {
          logInternalError({ path: c.req.path, procedure: path, type, code: error.code }, error.cause ?? error);
        }
      },
    });
    return handle(c, next);
  });

  return app;
}
