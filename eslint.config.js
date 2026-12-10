// Flat config. Type-aware rules use the TypeScript 6 JS API (`typescript` is aliased to @typescript/typescript6),
// while `tsc` (type checking) is the native TypeScript 7 binary (`@typescript/native`). See README "TypeScript".
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['node_modules/**', '.claude/**', '**/dist/**', '**/coverage/**', 'tests/fixtures/**', 'planning/**', 'docs/**', 'spikes/**', '**/*.py',
    // the generated-app template is its own npm project with its own lint config and dependencies (E09-02)
    'packages/starter/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  { files: ['**/*.js', '**/*.mjs'], extends: [tseslint.configs.disableTypeChecked] },
);
