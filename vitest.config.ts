import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/fixtures/**', 'node_modules/**'],
    // Several tests copy the real Skills distribution (hundreds of files) or run git; give them room on a loaded machine.
    testTimeout: 60_000,
  },
});
