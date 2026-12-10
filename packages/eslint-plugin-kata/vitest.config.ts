import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Tests run against the sources of the workspace dependencies, so `npm test` does not depend on a prior build.
    alias: {
      '@katastudio/graph-contract': fileURLToPath(new URL('../graph-contract/src/index.ts', import.meta.url)),
      '@katastudio/analyzer-core': fileURLToPath(new URL('../analyzer-core/src/index.ts', import.meta.url)),
      '@katastudio/analyzer-ts': fileURLToPath(new URL('../analyzer-ts/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    // each test builds a TypeScript Program through typescript-eslint (fixture app with drizzle-orm and workers types)
    testTimeout: 120_000,
  },
});
