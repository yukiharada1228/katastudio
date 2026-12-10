import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Tests run against the sources of the workspace dependencies, so `npm test` does not depend on a prior build.
    alias: {
      '@katastudio/graph-contract': fileURLToPath(new URL('../graph-contract/src/index.ts', import.meta.url)),
      '@katastudio/analyzer-core': fileURLToPath(new URL('../analyzer-core/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    // each test starts a Python process and parses from scratch (visit orders); allow a loaded machine
    testTimeout: 120_000,
  },
});
