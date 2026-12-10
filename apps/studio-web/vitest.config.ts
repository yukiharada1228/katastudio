import { defineConfig } from "vitest/config";
import { sharedConfig } from "./vite.config.ts";

export default defineConfig({
  ...sharedConfig,
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    testTimeout: 30_000,
  },
});
