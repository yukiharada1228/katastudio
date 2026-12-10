import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Tests run against the engine's source, so `npm test` does not depend on a prior build of module-engine.
    alias: { '@katastudio/module-engine': fileURLToPath(new URL('../module-engine/src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
