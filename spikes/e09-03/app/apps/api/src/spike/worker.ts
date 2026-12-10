// NEW (KataStudio, E09-03). Minimal Worker entry wiring the extracted context end to end:
// Better Auth (/api/auth/*) -> session -> tRPC (/api/trpc/*) -> handler -> use-case -> D1 repository.
// VideoQ's own entry (`apps/api/src/index.ts`, `app.ts`, `trpc/context.ts`) mounts the whole business
// app (and `app.ts` / `trpc/context.ts` contain non-author lines), so it is not copied.
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { Hono } from "hono";
import { appRouter } from "@videoq/trpc";
import { createD1Auth } from "../persistence/d1/auth";
import { accountHandlers } from "../trpc/handlers/account";
import { createRpcCaller } from "../trpc/handlers/shared";
import type { AppEnv } from "../types/bindings";
import { runAtomicityProbes } from "./atomicity";

const app = new Hono<AppEnv>();

app.on(["GET", "POST"], "/api/auth/*", (c) => createD1Auth(c.env, c.env.DB).handler(c.req.raw));

app.all("/api/trpc/*", async (c) => {
  const session = await createD1Auth(c.env, c.env.DB).api.getSession({ headers: c.req.raw.headers });
  const userId = session?.user.id ?? null;
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext: () => ({
      userId,
      assertAdmin: () => Promise.reject(new Error("no admin procedures in this spike")),
      call: createRpcCaller(accountHandlers(c, userId)),
    }),
  });
});

// Spike-only probe: runs the batch / conditional-DML cases inside workerd against the real D1 binding.
app.post("/spike/atomicity", async (c) => c.json(await runAtomicityProbes(c.env.DB)));

export default app;
