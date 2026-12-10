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
  { selector: "CallExpression[callee.name='require']", message: "No require() in inner layers (C6)." },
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

// Persistence boundary (E29-01, ADR-019, ADR-041): where Drizzle may be imported and what the composition root may
// do. Syntactic and interim: the type-aware checker of forbidden APIs and sql forms is E29-02 (ADR-019 D-2 … D-7);
// these rules do not claim its completeness. test/boundaries/persistence.test.ts injects violations.
// Persistence code: a module's persistence adapters and schema (adapters/, except the tRPC router) and platform/db.
const PERSISTENCE = [
  ...inApp("packages/modules/*/adapters/**/*.ts"),
  ...inApp("packages/platform/db/**/*.ts"),
];
const ROUTERS = inApp("packages/modules/*/adapters/router.ts");
const COMPOSITION = inApp("apps/api/src/composition.ts");
const DB_SCHEMA = inApp("apps/api/src/db-schema.ts");
const APP_CODE = [...inApp("apps/**/*.{ts,tsx}"), ...inApp("packages/**/*.ts")];
const APP_TESTS = ["test/fixtures/*/packages/modules/*/test/**", "**/*.test.{ts,tsx}", "**/*.stories.tsx"];
// DB drivers and Drizzle's driver entries (ADR-019 D-2 (e)). drizzle-orm/d1 is for the composition root only.
// A bare specifier or any subpath of: node:sqlite, better-sqlite3, sqlite3, bun:sqlite, @libsql/client, the PostgreSQL
// and MySQL drivers, miniflare, wrangler.
const DRIVER_PATTERNS = [
  {
    regex: "^(?:node:sqlite|better-sqlite3|sqlite3|bun:sqlite|@libsql/client|pg|postgres|mysql2|miniflare|wrangler)(?:/|$)",
    message: "No database driver in app code: persistence goes through Drizzle on the D1 binding (ADR-019 D-2 (e)).",
  },
];
/** @param {string} message */
const drizzleEntries = (message) => ({ regex: "^drizzle-orm/(?!sqlite-core$)", message });
const NO_DRIZZLE = {
  regex: "^drizzle-(?:orm|kit)(?:/|$)",
  message: "Only persistence adapters (packages/modules/<ctx>/adapters, not the router), packages/platform/db and the composition root use Drizzle (ADR-041, E29-01).",
};
const COMPOSITION_DRIZZLE = {
  regex: "^drizzle-orm(?!/d1$)(?:/|$)",
  message: "The composition root imports drizzle() from drizzle-orm/d1 only: no builders, operators or sql (E29-01).",
};
// no-restricted-imports sees static imports and `export … from` only. The same patterns are applied to dynamic
// `import("…")`, `require("…")` and `import x = require("…")` with a string-literal specifier through
// no-restricted-syntax. A computed specifier (a variable, a template with expressions) is not resolved: E29-02.
/**
 * @param {{ regex: string, message: string }[]} patterns
 * @returns {{ selector: string, message: string }[]}
 */
const noDynamicImports = (patterns) =>
  patterns.flatMap(({ regex, message }) => {
    // esquery ends a regex at "/": write it as \x2F.
    const re = `/${regex.replaceAll("/", "\\x2F")}/`;
    return [
      { selector: `ImportExpression > Literal.source[value=${re}]`, message },
      { selector: `ImportExpression > TemplateLiteral.source[expressions.length=0] > TemplateElement[value.cooked=${re}]`, message },
      { selector: `CallExpression[callee.name='require'] > Literal.arguments[value=${re}]`, message },
      { selector: `TSExternalModuleReference > Literal.expression[value=${re}]`, message },
    ];
  });
// Calls that run a query (Drizzle builders and the D1 binding's own methods). The composition root makes none.
const QUERY_METHODS = ["select", "selectDistinct", "insert", "update", "delete", "with", "\\$with", "\\$count", "query", "batch", "run", "all", "get", "values", "prepare", "exec", "dump", "transaction", "withSession"];
/** @type {import("eslint").Linter.RuleEntry} */
const COMPOSITION_RUNS_NO_QUERY = [
  "error",
  ...noDynamicImports([COMPOSITION_DRIZZLE, ...DRIVER_PATTERNS]),
  {
    selector: `CallExpression[callee.type='MemberExpression'][callee.property.name=/^(?:${QUERY_METHODS.join("|")})$/]`,
    message: "The composition root injects bindings only: it runs no query and no business logic (ADR-041, E29-01). Put the query in a repository.",
  },
  {
    selector: "MemberExpression[object.type='MemberExpression'][object.property.name='DB']",
    message: "The D1 binding is only passed to drizzle() (ADR-019 D-2 (a)).",
  },
];
// Members of the Drizzle database and the sql tag that are forbidden everywhere in app code (ADR-019 D-2 (b), (c)).
/** @type {import("eslint").Linter.RuleEntry} */
const FORBIDDEN_DB_MEMBERS = [
  "error",
  { property: "transaction", message: "db.transaction always fails on D1: use db.batch, with a receipt guard for preconditions (ADR-019 D-2 (b))." },
  { property: "$client", message: "No access to the driver client behind the Drizzle database (ADR-019 D-2 (b))." },
  ...["raw", "identifier", "join", "empty", "fromList", "comment"].map((property) => ({
    object: "sql",
    property,
    message: `sql.${property} is forbidden (ADR-019 D-2 (c)): use the Drizzle builders and operators.`,
  })),
  { property: "getSQL", message: ".getSQL() is forbidden (ADR-019 D-2 (c)): pass subqueries to Drizzle operators." },
];

const PERSISTENCE_PATTERNS = [
  drizzleEntries("Persistence code imports drizzle-orm and drizzle-orm/sqlite-core only; drizzle() over the binding is the composition root's (ADR-019 D-2 (e))."),
  ...DRIVER_PATTERNS,
];
const SCHEMA_PATTERNS = [{ ...NO_DRIZZLE, message: "db-schema.ts only re-exports each module's tables from its index.ts (ADR-041)." }, ...DRIVER_PATTERNS];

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
          "./tsconfig.compute.json",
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
  // Persistence boundary (E29-01). Inner layers come after it and keep their stricter no-restricted-imports.
  { files: APP_CODE, ignores: APP_TESTS, rules: { "no-restricted-properties": FORBIDDEN_DB_MEMBERS } },
  {
    files: APP_CODE,
    ignores: [...APP_TESTS, ...PERSISTENCE, ...COMPOSITION, ...DB_SCHEMA],
    rules: {
      "no-restricted-imports": ["error", { patterns: [NO_DRIZZLE, ...DRIVER_PATTERNS] }],
      "no-restricted-syntax": ["error", ...noDynamicImports([NO_DRIZZLE, ...DRIVER_PATTERNS])],
    },
  },
  {
    files: ROUTERS,
    ignores: APP_TESTS,
    rules: {
      "no-restricted-imports": ["error", { patterns: [NO_DRIZZLE, ...DRIVER_PATTERNS] }],
      "no-restricted-syntax": ["error", ...noDynamicImports([NO_DRIZZLE, ...DRIVER_PATTERNS])],
    },
  },
  {
    files: PERSISTENCE,
    ignores: [...APP_TESTS, ...ROUTERS],
    rules: {
      "no-restricted-imports": ["error", { patterns: PERSISTENCE_PATTERNS }],
      "no-restricted-syntax": ["error", ...noDynamicImports(PERSISTENCE_PATTERNS)],
    },
  },
  {
    files: COMPOSITION,
    rules: {
      "no-restricted-imports": ["error", { patterns: [COMPOSITION_DRIZZLE, ...DRIVER_PATTERNS] }],
      "no-restricted-syntax": COMPOSITION_RUNS_NO_QUERY,
    },
  },
  {
    files: DB_SCHEMA,
    rules: {
      "no-restricted-imports": ["error", { patterns: SCHEMA_PATTERNS }],
      "no-restricted-syntax": ["error", ...noDynamicImports(SCHEMA_PATTERNS)],
    },
  },
  innerLayer("packages/shared/**/*.ts", ["modules", "platform", "apps"]),
  innerLayer("packages/modules/*/domain/**/*.ts", ["application", "adapters", "contracts", "platform", "apps"]),
  innerLayer("packages/modules/*/application/**/*.ts", ["adapters", "contracts", "platform", "apps"]),
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
);
