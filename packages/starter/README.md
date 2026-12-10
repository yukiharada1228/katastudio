# kata-starter

The template of a KataStudio generated app. This version holds the API base only: a Hono app on Cloudflare
Workers (run locally with workerd), tRPC procedures with Zod input/output, the error contract and the
composition root. The web app, persistence and authentication are added by later steps; the quality setup is in place.

## Layout (ADR-041)

| Path | Role |
|---|---|
| `apps/api/src/index.ts` | Workers entry |
| `apps/api/src/app.ts` | Hono assembly: `/health`, `/api/trpc/*`, error handlers |
| `apps/api/src/router.ts` | All module routers and the `AppRouter` type |
| `apps/api/src/composition.ts` | Composition root: bindings to adapters and ports (no queries) |
| `apps/api/src/bindings.ts` | Workers bindings (`DB`: local D1) |
| `packages/modules/<context>/` | A module: `domain/`, `application/`, `adapters/` (incl. `router.ts`), `contracts.ts`, `index.ts` |
| `packages/platform/` | Technical base: tRPC init and error mapping, HTTP error contract, D1 connection, input parts |
| `packages/shared/` | Pure shared types: `result.ts` (`Result`), `domain-kit.ts` (type-only markers of domain elements, ADR-007), application errors, text values |
| `test/fixtures/booking/` | Example module with a port (domain, use-cases, Drizzle and in-memory adapters, composition). A fixture, not shipped |

## Boundaries (E10-02)

- `domain/` is pure: types, operations and errors declared with `packages/shared/domain-kit.ts`, returning `Result`.
  No package, no I/O, no clock.
- `application/` holds the use-cases and the ports they need (`ports.ts`), in domain types only. A use-case returns
  `Result`; a port that throws becomes a failure the use-case defines.
- `adapters/` implements the ports (Drizzle, in-memory) and the tRPC router. Only `apps/api/src/composition.ts`
  binds ports to adapters, from the bindings, without running a query.
- A module's `index.ts` exports by name what the outside wires or reads (router factory, adapter factories and
  deps types for the composition root, tables), not its domain operations or use-cases, and never `export *`.
- Checked by `npm run typecheck` (`tsconfig.inner.json`: shared, domain and application without Workers types and
  without packages), `npm run lint` (import restrictions of the inner layers, interim until the rule analyzer) and
  `test/boundaries/` (both fail on an injected drizzle-orm / hono import; a relative path into `node_modules` and
  triple-slash references are caught by ESLint only). See `test/fixtures/booking/README.md`.

## Error contract

- tRPC: failures keep tRPC's shape. `data.applicationCode` carries the application code (`VALIDATION_ERROR` for
  invalid input, with `data.details` per field), and internal failures are a fixed `500` with
  `"An internal server error occurred."`, without stack, details or cause.
- Other routes: `{ "error": { "code", "message", "details"? } }` with the status of the failure.
- Application failures (`packages/shared/application-errors.ts`) map to HTTP: validation 400, unauthorized 401,
  forbidden 403, not_found 404, conflict 409, too_large 413, unavailable 503 (500 through tRPC).

## Scripts

```sh
npm ci            # .npmrc keeps dependency install scripts off
npm run typecheck # native TypeScript 7 (`tsc`) on every tsconfig, see "Quality setup"
npm run lint
npm test          # API and adapters inside workerd with a local D1 database; domain and use-cases in Node
                  # without I/O (*.unit.test.ts); boundary checks on a copy of the template (test/boundaries);
                  # web components in jsdom with Testing Library (*.test.tsx); quality checks (test/quality)
npm run build     # wrangler deploy --dry-run --outdir dist (bundles locally, uploads nothing)
npm run build-storybook   # static Storybook in storybook-static/ (telemetry off)
npx playwright install chromium   # once, for the story tests
npm run test:storybook    # every story as a browser test in headless Chromium: play functions and accessibility
npm run storybook         # Storybook dev server on 127.0.0.1:6006 (update check off: --no-version-updates)
```

## Quality setup (E38-03)

All versions are fixed by `dependency-allowlist.json` (ADR-031).

- TypeScript: `tsc` is the native TypeScript 7 (`@typescript/native`); ESLint (typescript-eslint) uses the
  TypeScript 6 API (`typescript`, an alias of `@typescript/typescript6`, which every `typescript` peer resolves to
  through `overrides`).
- tsconfig files: `tsconfig.json` (Workers code), `tsconfig.inner.json` (inner layers), `tsconfig.test.json`
  (workerd tests), `tsconfig.node.json` (tool configs and Node tests), `tsconfig.web.json` (web app code, DOM,
  `skipLibCheck: false`), `tsconfig.web-test.json` (web tests), `tsconfig.storybook.json` (`.storybook` and stories;
  the only web config with `skipLibCheck: true`, because Storybook's own type definitions fail to check).
- ESLint: type-aware typescript-eslint everywhere, plus React hooks, fast-refresh and browser globals for
  `apps/web`, `test/web` and `.storybook`.
- Vitest projects (`vitest.config.ts`): `workers`, `unit`, `boundaries`, `quality`, `web` (jsdom,
  `test/web/setup.ts` registers the jest-dom matchers). Stories run through `vitest.storybook.config.ts`
  (`@storybook/addon-vitest`, `@vitest/browser-playwright`).
- Storybook 10 (`.storybook/`): React + Vite with the docs, a11y (`test: "error"`) and vitest addons. Stories are
  read from `apps/web/src` and `test/web`.
- CSS: Tailwind CSS v4 through PostCSS (`postcss.config.mjs`). The app's CSS entry comes with the design system.
- `storybook dev` checks storybook.js.org for a new version once a day unless `--no-version-updates` is given
  (telemetry settings do not stop it). The `storybook` script passes it; keep it when you change the script.
- Use only `storybook dev` and `storybook build` (the npm scripts). Other Storybook subcommands (`--version`, `add`,
  `upgrade`, `init`, …) download `@storybook/cli` or `create-storybook` through npx, outside the lockfile.
- `test/web/probe/` is a small component with a test and stories that exercise all of the above. It is not app code.

Everything runs locally. No Cloudflare account, login or remote resource is used.
