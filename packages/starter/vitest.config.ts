import { cloudflareTest } from "@cloudflare/vitest-plugin";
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
          exclude: ["**/*.unit.test.ts", "test/boundaries/**", "test/web/**", "**/node_modules/**"],
          // The tests run inside workerd, which has no access to a module cache on the host disk.
          fsModuleCache: false,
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
        // Web base and the booking fixture's screens (E38-02): jsdom, Testing Library, the fixture API in-process.
        test: {
          name: "web",
          environment: "jsdom",
          include: ["test/web/**/*.test.ts", "test/web/**/*.test.tsx"],
          setupFiles: ["test/web/setup.ts"],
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
    ],
  },
});
