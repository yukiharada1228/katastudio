// Browser E2E suite of the starter (E38-06, FE-03, ADR-031): Playwright 1.65.1 (the `playwright` package already
// pinned for the Storybook tests; its runner is `playwright/test`), Chromium, headless, run by `npm run test:e2e`.
//
// Two projects, each against a dev stack on loopback:
//   starter       `npm run dev` (scripts/dev.ts, E09-04): the welcome screen and /health through the web server;
//   crud-fixture  the booking fixture (test/fixtures/booking) on the same kind of stack (test/e2e/fixture-stack.ts:
//                 workerd with a local D1 created empty per run, Vite with the starter's web config): create → list →
//                 update → delete.
// Playwright starts both stacks on their own ports (test/e2e/ports.ts) and stops them afterwards. With
// KATA_E2E_SERVERS=external it starts nothing and fails at once, with a message, when a stack does not answer
// (test/e2e/global-setup.ts). A trace of every test is kept in test-results/e2e/ (open it with
// `npx playwright show-trace <trace.zip>`); CI keeps it as an artifact.
import { defineConfig, devices, type PlaywrightTestConfig } from "playwright/test";
import { e2ePort } from "./test/e2e/ports.ts";

const external = process.env.KATA_E2E_SERVERS === "external";
const starterWeb = external ? e2ePort(process.env, "KATA_WEB_PORT") : e2ePort(process.env, "KATA_E2E_STARTER_WEB_PORT");
const fixtureWeb = e2ePort(process.env, "KATA_E2E_FIXTURE_WEB_PORT");
const starterOrigin = `http://127.0.0.1:${starterWeb}`;
const fixtureOrigin = `http://127.0.0.1:${fixtureWeb}`;

const STARTUP_MS = 180_000;
type WebServer = Extract<NonNullable<PlaywrightTestConfig["webServer"]>, unknown[]>[number];

/** A dev stack Playwright starts before the suite and stops (SIGTERM) after it. */
const managed = (name: string, command: string, origin: string, env: Record<string, string>): WebServer => ({
  name,
  command,
  url: `${origin}/health`,
  env,
  // A server already answering on the port is an error, not reused: the suite runs against the stack it started.
  reuseExistingServer: false,
  timeout: STARTUP_MS,
  stdout: "pipe",
  stderr: "pipe",
  gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
});

const managedServers: WebServer[] = [
  managed("starter (npm run dev)", "node scripts/dev.ts", starterOrigin, {
    KATA_WEB_PORT: String(starterWeb),
    KATA_API_PORT: String(e2ePort(process.env, "KATA_E2E_STARTER_API_PORT")),
  }),
  managed("CRUD fixture", "node test/e2e/fixture-stack.ts", fixtureOrigin, {
    KATA_E2E_FIXTURE_WEB_PORT: String(fixtureWeb),
    KATA_E2E_FIXTURE_API_PORT: String(e2ePort(process.env, "KATA_E2E_FIXTURE_API_PORT")),
  }),
];

export default defineConfig({
  testDir: "test/e2e",
  testMatch: "*.spec.ts",
  outputDir: "test-results/e2e",
  // The fixture's database is shared by the tests of one run: one worker, tests in file order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: process.env.CI !== undefined,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  globalSetup: "./test/e2e/global-setup.ts",
  use: {
    ...devices["Desktop Chrome"],
    headless: true,
    locale: "en-US",
    trace: "on",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "starter", testMatch: "starter.spec.ts", use: { baseURL: starterOrigin } },
    { name: "crud-fixture", testMatch: "crud-fixture.spec.ts", use: { baseURL: fixtureOrigin } },
  ],
  ...(external ? {} : { webServer: managedServers }),
});
