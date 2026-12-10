// ESLint flat config of the template: type-aware typescript-eslint rules everywhere (E09-02), the inner-layer
// import restrictions (E10-02) and the web rules (E38-03: React hooks, Vite fast refresh, browser globals).
// ESLint runs on the TypeScript 6 API (`typescript`, TS 6.0.2 alias); `tsc` is the native TypeScript 7.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

const WEB = [
  "apps/web/**/*.{ts,tsx}",
  "test/fixtures/*/apps/web/**/*.{ts,tsx}",
  "test/web/**/*.{ts,tsx}",
  "test/e2e/fixture/web/**/*.{ts,tsx}",
  ".storybook/**/*.{ts,tsx}",
];

// Interim import restrictions of the inner layers (E10-02, ADR-041). The rule analyzer of architecture/rules.json
// (E16-01, `kata check`) replaces them; tsconfig.inner.json checks the same boundary at the type level.
// The fixture apps under test/fixtures/ follow the app layout and get the same rules.
/** @param {string} pattern */
const inApp = (pattern) => [pattern, `test/fixtures/*/${pattern}`];
// Anything that does not start with "./" or "../" is a package or an absolute path: both are rejected.
const PACKAGE = { regex: "^(?!\\.{1,2}/)", message: "shared, domain and application import no package (ADR-041). Put it behind a port." };
// A relative path into node_modules reaches a package without a bare name, which tsconfig.inner.json's `paths` does not see.
const NODE_MODULES = {
  regex: "(?:^|/)node_modules(?:/|$)",
  message: "shared, domain and application import no package, not even through a relative path into node_modules (ADR-041).",
};
/** @param {string[]} names */
const outerLayer = (names) => ({
  regex: `^\\.{1,2}/(?:.*/)?(?:${names.join("|")})(?:/|\\.ts$|$)`,
  message: "An inner layer does not import an outer one (architecture/rules.json): depend on a port in application/ports.ts.",
});
/** @type {import("eslint").Linter.RuleEntry} */
const NO_IMPORT_TYPE_OR_DYNAMIC_IMPORT = [
  "error",
  { selector: "TSImportType", message: "Use `import type` at the top; inner layers do not reference other files through import('…')." },
  { selector: "ImportExpression", message: "No dynamic import in inner layers (C6)." },
  { selector: "TSExternalModuleReference", message: "No `import x = require(…)` in inner layers (C6)." },
];
// `/// <reference types|lib|path>` brings in Workers, DOM or Node types although tsconfig.inner.json sets `types: []`.
/** @type {import("eslint").Linter.RuleEntry} */
const NO_TRIPLE_SLASH = ["error", { lib: "never", path: "never", types: "never" }];
/**
 * @param {string} pattern files of the inner layer
 * @param {string[]} outer directory names the layer must not import
 * @returns {import("eslint").Linter.Config}
 */
const innerLayer = (pattern, outer) => ({
  files: inApp(pattern),
  rules: {
    "no-restricted-imports": ["error", { patterns: [PACKAGE, NODE_MODULES, outerLayer(outer)] }],
    "no-restricted-syntax": NO_IMPORT_TYPE_OR_DYNAMIC_IMPORT,
    "@typescript-eslint/triple-slash-reference": NO_TRIPLE_SLASH,
  },
});

export default defineConfig(
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "**/.wrangler/**",
      "storybook-static/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "architecture/no-external-packages.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: [
          "./tsconfig.json",
          "./tsconfig.test.json",
          "./tsconfig.node.json",
          "./tsconfig.web.json",
          "./tsconfig.web-test.json",
          "./tsconfig.web-fixture.json",
          "./tsconfig.storybook.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { "@typescript-eslint/no-floating-promises": "error" },
  },
  {
    files: WEB,
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  // Stories and the Storybook config export metadata next to components by design.
  { files: ["**/*.stories.{ts,tsx}", ".storybook/**/*.{ts,tsx}"], rules: { "react-refresh/only-export-components": "off" } },
  innerLayer("packages/shared/**/*.ts", ["modules", "platform", "apps"]),
  innerLayer("packages/modules/*/domain/**/*.ts", ["application", "adapters", "contracts", "platform", "apps"]),
  innerLayer("packages/modules/*/application/**/*.ts", ["adapters", "contracts", "platform", "apps"]),
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
);
