import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests run against the domain's source, so `npm test` does not depend on a prior build.
  resolve: { alias: { '@katastudio/control-domain': fileURLToPath(new URL('../control-domain/src/index.ts', import.meta.url)) } },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
