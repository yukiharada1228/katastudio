// Flat config. Type-aware rules use the TypeScript 6 JS API (`typescript` is aliased to @typescript/typescript6),
// while `tsc` (type checking) is the native TypeScript 7 binary (`@typescript/native`). See README "TypeScript".
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['node_modules/**', '.claude/**', '**/dist/**', '**/storybook-static/**', '**/coverage/**', 'tests/fixtures/**', 'planning/**', 'docs/**', 'spikes/**', '**/*.py',
    // the generated-app template is its own npm project with its own lint config and dependencies (E09-02)
    'packages/starter/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  { files: ['**/*.js', '**/*.mjs'], extends: [tseslint.configs.disableTypeChecked] },
  // The UI packages' Storybook files are outside their tsconfig.json (Storybook's type definitions need skipLibCheck,
  // ADR-032 (14)); they are linted with the package's tsconfig.storybook.json.
  {
    files: ['packages/*/.storybook/**/*.ts', 'packages/*/stories/**/*.tsx', 'apps/*/.storybook/**/*.ts', 'apps/*/stories/**/*.tsx'],
    languageOptions: {
      parserOptions: { projectService: false, project: ['packages/*/tsconfig.storybook.json', 'apps/*/tsconfig.storybook.json'], tsconfigRootDir: import.meta.dirname },
    },
  },
);
