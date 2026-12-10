// Minimal flat config for the API base (E09-02). The full quality setup is E38-03.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// Interim import restrictions of the inner layers (E10-02, ADR-041). The rule analyzer of architecture/rules.json
// (E16-01, `kata check`) replaces them; tsconfig.inner.json checks the same boundary at the type level.
// The fixture apps under test/fixtures/ follow the app layout and get the same rules.
/** @param {string} pattern */
const inApp = (pattern) => [pattern, `test/fixtures/*/${pattern}`];
const PACKAGE = { regex: "^(?![./])", message: "shared, domain and application import no package (ADR-041). Put it behind a port." };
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

export default defineConfig(
  { ignores: ["node_modules/**", "dist/**", ".wrangler/**", "architecture/no-external-packages.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.test.json", "./tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { "@typescript-eslint/no-floating-promises": "error" },
  },
  {
    files: inApp("packages/shared/**/*.ts"),
    rules: {
      "no-restricted-imports": ["error", { patterns: [PACKAGE, outerLayer(["modules", "platform", "apps"])] }],
      "no-restricted-syntax": NO_IMPORT_TYPE_OR_DYNAMIC_IMPORT,
    },
  },
  {
    files: inApp("packages/modules/*/domain/**/*.ts"),
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [PACKAGE, outerLayer(["application", "adapters", "contracts", "platform", "apps"])] },
      ],
      "no-restricted-syntax": NO_IMPORT_TYPE_OR_DYNAMIC_IMPORT,
    },
  },
  {
    files: inApp("packages/modules/*/application/**/*.ts"),
    rules: {
      "no-restricted-imports": ["error", { patterns: [PACKAGE, outerLayer(["adapters", "contracts", "platform", "apps"])] }],
      "no-restricted-syntax": NO_IMPORT_TYPE_OR_DYNAMIC_IMPORT,
    },
  },
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
);
