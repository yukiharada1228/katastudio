// The MSW server of the vitest project "web" (E38-06): test/web/setup.ts starts it for every test file. It answers
// what a test registers with `server.use(...)` (handlers in ./trpc.ts) and /health. Any other request fails the
// test (`onUnhandledFrame: "error"`, MSW 3's name for `onUnhandledRequest`), so a component test never reaches a
// real server by accident. Tests that replace the global fetch themselves (test/web/fixture-api.ts) bypass it.
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

export const baseHandlers = [http.get("*/health", () => HttpResponse.json({ data: { status: "ok" } }))];

export const server = setupServer(...baseHandlers);
