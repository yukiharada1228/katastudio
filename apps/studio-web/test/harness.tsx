// Test harness: the real routes and providers against the contract's MSW mock backend (no real server, no network:
// any request outside the mock fails the test).
import { MockBackend, createHandlers, type ScenarioName } from "@katastudio/control-contracts/mocks";
import { cleanup, render, type RenderResult } from "@testing-library/react";
import axe from "axe-core";
import type { HttpHandler } from "msw";
import { setupServer } from "msw/node";
import { createMemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { createApiClient } from "../src/api/client";
import { createSessionStore, type SessionStore } from "../src/api/session";
import { StudioApp, createQueryClient } from "../src/app/app";
import { routes } from "../src/app/routes";

export const STUDIO = "http://127.0.0.1:4310";
export const TEST_SESSION = "test-session-0123456789abcdef";

export const server = setupServer();

/** Every request the screens sent, in order (cloned before the mock reads the body). */
export const requests: Request[] = [];

export function installHarness(): void {
  beforeAll(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }));
    server.events.on("request:start", ({ request }) => {
      requests.push(request.clone());
    });
    server.listen({ onUnhandledFrame: "error" });
  });
  afterEach(() => {
    cleanup();
    server.resetHandlers();
    requests.length = 0;
    sessionStorage.clear();
    localStorage.clear();
  });
  afterAll(() => {
    server.close();
    vi.unstubAllGlobals();
  });
}

export interface StudioRender extends RenderResult {
  readonly backend: MockBackend;
  readonly session: SessionStore;
  readonly router: ReturnType<typeof createMemoryRouter>;
}

export interface RenderOptions {
  readonly path?: string;
  readonly scenario?: ScenarioName;
  readonly backend?: MockBackend;
  readonly session?: string | null;
  /** Handlers tried before the mock backend (to inject failures). */
  readonly overrides?: readonly HttpHandler[];
}

export function renderStudio(opts: RenderOptions = {}): StudioRender {
  const backend = opts.backend ?? new MockBackend({ scenario: opts.scenario ?? "ready" });
  server.use(...(opts.overrides ?? []), ...createHandlers({ backend, origin: STUDIO }));
  const session = createSessionStore(null);
  const initial = opts.session === undefined ? TEST_SESSION : opts.session;
  if (initial !== null) session.set(initial);
  const api = createApiClient({ baseUrl: STUDIO, session: () => session.get(), onUnauthorized: () => session.clear() });
  const router = createMemoryRouter(routes, { initialEntries: [opts.path ?? "/"] });
  const result = render(<StudioApp api={api} session={session} queryClient={createQueryClient({ retry: false })} router={router} mode="light" />);
  return { ...result, backend, session, router };
}

/** The calls of one procedure that reached the mock. */
export function callsOf(procedure: string): Request[] {
  return requests.filter((r) => new URL(r.url).pathname === `/api/trpc/${procedure}`);
}

/** axe-core on the rendered screen. color-contrast needs layout, which jsdom does not have. */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
