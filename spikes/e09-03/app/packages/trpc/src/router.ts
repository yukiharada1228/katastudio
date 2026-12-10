// NEW (KataStudio, E09-03). VideoQ `packages/trpc/src/router.ts` has lines from a non-author account
// (E09-01 section 8.2), so it is not copied. One router for the one extracted context.
import { t } from "./init";
import { accountRouter } from "./routers/account";

export const appRouter = t.router({ account: accountRouter });
export type AppRouter = typeof appRouter;
