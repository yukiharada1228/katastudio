import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (pkg: string): string => fileURLToPath(new URL(`../${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  // Tests run against the dependencies' source, so `npm test` does not depend on a prior build.
  resolve: {
    alias: {
      '@katastudio/control-domain': src('control-domain'),
      '@katastudio/control-application': src('control-application'),
      '@katastudio/graph-contract': src('graph-contract'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
