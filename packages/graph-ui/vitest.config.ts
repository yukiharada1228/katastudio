import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Tests run against the contract's source, so `npm test` does not depend on a prior build of graph-contract.
    alias: { "@katastudio/graph-contract": fileURLToPath(new URL("../graph-contract/src/index.ts", import.meta.url)) },
  },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    // The rendering tests opt into jsdom with a file comment; the others run in Node.
    environment: "node",
    testTimeout: 60_000,
  },
});
