import { cloudflareTest } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        // API, adapters and the composition root: inside workerd with a local D1 database.
        plugins: [
          cloudflareTest({
            remoteBindings: false,
            wrangler: { configPath: "./wrangler.jsonc" },
            miniflare: {
              // The API never calls out; any outbound request in a test is a failure.
              outboundService: (request: Request) => new Response(`Unexpected outbound request: ${new URL(request.url).origin}`, { status: 599 }),
            },
          }),
        ],
        test: {
          name: "workers",
          include: ["test/**/*.test.ts"],
          exclude: ["**/*.unit.test.ts", "test/boundaries/**", "test/web/**", "test/quality/**", "test/contract/**", "test/compute/**", "**/node_modules/**"],
          // The tests run inside workerd, which has no access to a module cache on the host disk.
          fsModuleCache: false,
          // The first request in a fresh workerd isolate compiles the whole app; on a busy machine that alone can take over 5s.
          testTimeout: 30_000,
        },
      },
      {
        // Domain and use-cases (ADR-041 E10-02): plain Node, no Workers runtime, no D1 binding, network refused.
        test: {
          name: "unit",
          environment: "node",
          include: ["test/**/*.unit.test.ts"],
          setupFiles: ["test/no-io.setup.ts"],
        },
      },
      {
        // Boundary checks: run tsc and ESLint on a copy of the template with a forbidden import added.
        test: {
          name: "boundaries",
          environment: "node",
          include: ["test/boundaries/**/*.test.ts"],
          testTimeout: 180_000,
        },
      },
      {
        // Quality setup (E38-03): pinned toolchain versions, and tsc / ESLint failing on injected errors.
        test: {
          name: "quality",
          environment: "node",
          include: ["test/quality/**/*.test.ts"],
          testTimeout: 180_000,
        },
      },
      {
        // The npm scripts contract (E09-04): script names and guards, `npm run dev` (Wrangler and Vite on loopback)
        // and the db scripts on a temporary local D1 database. Starts real processes, so the files run one by one.
        test: {
          name: "contract",
          environment: "node",
          include: ["test/contract/**/*.test.ts"],
          fileParallelism: false,
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
      {
        // The optional Python compute service (E11-02): the platform HTTP client against a mocked service (MSW), the
        // client generator, the module's migration through the db scripts, and one run against the real service
        // started with uv (skipped when uv or packages/starter-python is not there, unless
        // KATA_REQUIRE_PYTHON_COMPUTE=1). Node, because MSW, uv and the db scripts need it.
        test: {
          name: "compute",
          environment: "node",
          include: ["test/compute/**/*.test.ts"],
          fileParallelism: false,
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
      {
        // Web components (E38-03), the web base and the booking fixture's screens (E38-02, the fixture API served
        // in-process): React in jsdom with Testing Library. Stories run in a real browser through
        // vitest.storybook.config.ts (`npm run test:storybook`).
        plugins: [react({ disableOxcRecommendation: true })],
        test: {
          name: "web",
          environment: "jsdom",
          include: ["apps/web/src/**/*.test.{ts,tsx}", "test/web/**/*.test.{ts,tsx}"],
          setupFiles: ["test/web/setup.ts"],
          css: true,
        },
      },
    ],
  },
});
