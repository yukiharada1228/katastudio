import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    // The rendering tests opt into jsdom with a file comment; the others run in Node.
    environment: "node",
    testTimeout: 60_000,
  },
});
