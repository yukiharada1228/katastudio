// Setup of the vitest project "web" (jsdom): jest-dom matchers on this project's `expect` (E38-03); a fresh query
// cache, English messages and an online browser for every test (E38-02); rendered trees, stubbed globals (fetch)
// and listeners are removed afterwards. The MSW server (E38-06, ./mocks/server.ts) runs for the whole file; handlers a
// test adds with `server.use` are reset after it, and a request no handler answers fails the test.
import * as matchers from "@testing-library/jest-dom/matchers";
import { onlineManager } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import i18n from "../../apps/web/src/i18n/config";
import { appQueryClient, replaceAppQueryClient } from "../../apps/web/src/lib/query-client";
import { server } from "./mocks/server";

// Registered here instead of importing "@testing-library/jest-dom/vitest": the type augmentation shipped there
// (`Assertion<T = any>`) conflicts with Vitest 5's `Assertion<R, T>` under skipLibCheck false (TS2428).
// The matcher types come from ./jest-dom.d.ts.
expect.extend(matchers);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

beforeEach(async () => {
  replaceAppQueryClient();
  onlineManager.setOnline(true);
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  appQueryClient.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  server.resetHandlers();
});
