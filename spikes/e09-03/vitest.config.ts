import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@videoq/trpc": new URL("./app/packages/trpc/src/index.ts", import.meta.url).pathname } },
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
