# kata-starter

The template of a KataStudio generated app. This version holds the welcome screen, the API base (a Hono app on
Cloudflare Workers, run locally with workerd, tRPC procedures with Zod input/output, the error contract and the
composition root), the persistence base (Drizzle on a local D1 database, with an initial migration that creates no
table), the web base (React Router in declarative mode, TanStack Query, the tRPC client, i18next), the UI base (the
design system Astryx (MIT) 0.7.20 with its Neutral theme, the app theme, the CSS entry and the welcome panel; see
"UI base") and the npm scripts contract. The quality setup is in place. Authentication is added by a later step.

## UI base (E39-02, ADR-032, ADR-043)

The screens use the design system's pre-built components (`@astryxdesign/core/<Component>`), `className`, `style`
and Tailwind utilities only: no StyleX source (`stylex.create`, `@stylexjs/stylex` imports, `xstyle`), no swizzled
or template source, no `source` export condition (`docs/design-system/astryx-contract.md` section 2 in KataStudio).

| Path | Role |
|---|---|
| `apps/web/src/ui/app.css` | The CSS entry: the first stylesheet of the page (imported first by `main.tsx` and by the Storybook preview). Its first line fixes the layer order `reset, theme, base, astryx-base, astryx-theme, components, utilities` before the split Tailwind and design-system imports |
| `apps/web/src/ui/app-theme.tsx` | `AppTheme`: the root theme provider, one per document, around the app in `main.tsx`. `mode` is `system` (default), `light` or `dark`; it writes `data-theme` on `<html>` |
| `apps/web/src/ui/theme.ts` | The app theme: the Neutral theme, or Neutral extended with the tokens of `design-tokens.ts` |
| `apps/web/src/ui/design-tokens.ts` | The app's token overrides (empty: Neutral). Non-secret display values only, under the theme's token names (typed), as one value or `[light, dark]`. No other code reads them |
| `apps/web/src/ui/welcome-panel.tsx` | The welcome screen's panel |
| `scripts/check-css-layers.ts` | Checks the CSS entry's form and the built CSS's layer order as the pages load it (in `npm run build`) |
| `scripts/check-theme-contrast.ts` | Checks the theme's text contrast in light and dark (`node scripts/check-theme-contrast.ts apps/web/src/ui/design-tokens.ts`; also run by `test/quality/theme.test.ts`) |

Change the look through `design-tokens.ts`; do not redefine the design system's tokens (`--color-*`, `--spacing-*`,
...) or its internal variables (`--_*`) in CSS. The files under `apps/web/src/ui/` and the two scripts are copies of
KataStudio's `packages/starter-ui` and `packages/design-tokens` (MIT) and are yours to change in a generated app.
The design system and its fonts are not bundled with this template: `npm ci` fetches the pinned versions.

## Layout (ADR-041)

| Path | Role |
|---|---|
| `apps/api/src/index.ts` | Workers entry |
| `apps/api/src/app.ts` | Hono assembly: `/health`, `/api/trpc/*`, error handlers |
| `apps/api/src/router.ts` | All module routers and the `AppRouter` type |
| `apps/api/src/composition.ts` | Composition root: bindings to adapters and ports (no queries) |
| `apps/api/src/bindings.ts` | Workers bindings (`DB`: local D1) |
| `apps/api/src/db-schema.ts` | Every table of the app, re-exported from the modules (read by the migration generator). Empty in the starter |
| `migrations/<time>_<name>/` | Migrations (`migration.sql` and drizzle-kit's `snapshot.json`), applied by Wrangler to the local D1 database |
| `scripts/` | The commands behind the npm scripts: `dev.ts`, `wrangler.ts` (local-only Wrangler), `db/` (`generate.ts`, `check.ts`, `status.ts`, `migrate-local.ts`), `not-available.ts` |
| `drizzle.config.ts` | drizzle-kit's configuration (SQLite dialect, `apps/api/src/db-schema.ts`, `migrations/`); used only by `scripts/db/` |
| `apps/web/src/pages/home.tsx` | Welcome screen at `/` |
| `apps/web/src/main.tsx`, `app.tsx` | Browser entry (i18n, `BrowserRouter`) and the app below the router |
| `apps/web/src/routes.tsx` | Static route table (`docs/framework/conventions.md` C1) |
| `apps/web/src/lib/trpc.ts` | The app's tRPC client and TanStack Query options proxy (`import type { AppRouter }` only) |
| `apps/web/src/lib/` | `trpc-client.ts` (transport, 401 notification), `query-client.ts`, `session-query-boundary.tsx` (one cache per user), `cache.ts` (writes after a mutation), `query-status.tsx` (loading / offline / error), `use-unauthorized-navigation.ts`, `app-shell.tsx` |
| `apps/web/src/i18n/` | i18next setup and messages (ja, en) |
| `packages/modules/<context>/` | A module: `domain/`, `application/`, `adapters/` (incl. `router.ts`), `contracts.ts`, `index.ts` |
| `packages/platform/` | Technical base: tRPC init and error mapping, HTTP error contract, D1 connection (`db/`), input parts |
| `packages/shared/` | Pure shared types: `result.ts` (`Result`), `domain-kit.ts` (type-only markers of domain elements, ADR-007), application errors, text values |
| `packages/platform/compute/http-client.ts` | Client of the optional Python compute service (E11-02): loopback-only `COMPUTE_URL`, deadline, size cap, request and response checked with the generated Zod schemas, failures as values. See "Optional Python compute" |
| `scripts/compute/generate-client.ts` | Generates a module's typed client (Zod schemas, `endpoints`, and the `paths` / `components` declarations the Analyzer reads) from the service's committed `openapi.json`; `--check` fails when it is stale |
| `test/fixtures/compute/` | Example module calling the compute service: Inference Port, HTTP adapter over the generated client, result checked then stored with Drizzle. A fixture, not shipped |
| `test/fixtures/booking/` | Example module with a port and full CRUD (domain, use-cases, Drizzle and in-memory adapters, composition) and its screens (`apps/web`: list, create, cancel, detail). A fixture, not shipped |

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

## Persistence (E09-05, E29-01)

Drizzle ORM (`drizzle-orm` 1.0.0-rc.6, ADR-016) on the D1 binding `DB`, local only (ADR-050).

| Path | Role |
|---|---|
| `packages/platform/db/db.ts` | The `Db` type that persistence adapters receive. Only the composition root (`apps/api/src/composition.ts`) creates the database, with `drizzle(env.DB)`; it is the only file that imports `drizzle-orm/d1` or passes the binding (ADR-019 D-2 (a)/(e)), so there is no connection helper to call |
| `packages/platform/db/d1-binding.ts` | `MissingD1BindingError`: the composition root throws it when `DB` is not bound, so the API fails by name (logged as `"errorName":"MissingD1BindingError"`, answered with the fixed 500) instead of at the first query |
| `packages/platform/db/persistence-errors.ts` | `withPersistenceErrors(repository)`: the standard wrapper of a Drizzle repository; every method then rejects with `PersistenceError` only. `toPersistenceError(error)` classifies a Drizzle / D1 error by its SQLite constraint text (E29-01) |
| `packages/shared/persistence-error.ts` | `PersistenceError` (`unique-violation`, `foreign-key-violation`, `not-null-violation`, `check-violation`, `unavailable`, and the constraint's `table.column` target). Pure, so a use-case can tell the kinds apart; it carries no SQL, no parameter, no driver message and no cause |
| `packages/platform/db/mutation-receipts.ts` | Columns of a guard table for receipt-gated batches. A module that needs one declares `sqliteTable("<module>_mutation_receipts", mutationReceiptColumns())` in its `adapters/schema.ts` |
| `packages/modules/<context>/adapters/schema.ts` | The module's tables; `apps/api/src/db-schema.ts` re-exports them from each module's `index.ts` |
| `packages/modules/<context>/adapters/drizzle-<x>-repository.ts`, `<x>-mapper.ts` | The standard repository: the port implemented with Drizzle builders, wrapped with `withPersistenceErrors`; the mapper turns rows (`$inferSelect`) into domain values and port read models, so no Drizzle type reaches the port |

The standard repository (E29-01; the booking fixture is the reference: `test/fixtures/booking/packages/modules/booking/adapters/`):

- The port (`application/ports.ts`) is in domain types; the Drizzle adapter implements it and an in-memory adapter
  implements the same contract for use-case tests. Both run the same scenarios (CRUD, JOIN, aggregations, errors).
- Reads: builders with joins (`leftJoin` → a null child), `count()`, `sum()` (a string, NULL over no row: the mapper
  makes it 0), `countDistinct()`. Several reads that belong together go in one `db.batch` (one round trip).
- Writes of several statements: one `db.batch`, receipt-gated when there is a precondition (below).
- Errors: the port rejects with `PersistenceError` only; the use-case turns it into its own failure.

The starter itself has no table and no data: the example CRUD lives in `test/fixtures/booking/`. Its one migration,
`migrations/20261210171550_init/`, contains only comments: it starts the migration history (Wrangler's
`d1_migrations`) and drizzle-kit's snapshot chain (an empty SQLite schema) so that the first generated migration
follows it. It was made with `drizzle-kit generate --custom --name init` (drizzle-kit 1.0.0-rc.6) and its SQL
comment rewritten.

Rules (ADR-019, ADR-005 condition (5)):

- Queries use the Drizzle builders (`select`, `insert`, `update`, `delete`, `$count`, `batch`). No `db.transaction`
  (it always fails on D1), no `db.run/all/get/values`, no `$client`, no `sql.raw` / `sql.identifier` / `sql.join`,
  and no call on the D1 binding. Only the composition root passes the binding, to `drizzle()`.
- A `sql` fragment is allowed only in a persistence adapter or a schema file, and only in the forms of ADR-019 D-3
  (an expression of allowed functions and operators, or a single constant / primitive interpolation).
- Several statements that must succeed or fail together go in one `db.batch([...])` (one implicit transaction in
  D1). When the later statements depend on a precondition, the first statement inserts a guard row only if the
  precondition holds (`INSERT … SELECT … WHERE`), the later statements only touch the rows the guard names, and the
  last one deletes the guard with `returning`: one row back means the batch applied, none means the precondition did
  not hold and nothing changed. See `reschedule` in
  `test/fixtures/booking/packages/modules/booking/adapters/drizzle-booking-repository.ts`.
- Checked (E29-01): `npm run lint` restricts Drizzle to persistence adapters (`adapters/`, not `router.ts`),
  `packages/platform/db` and the composition root; `drizzle-orm/d1` to the composition root, which may not call a
  builder, a D1 binding method or import an operator (it injects bindings only); DB drivers everywhere; and
  `transaction`, `$client`, `sql.raw` / `identifier` / `join` / `empty` / `fromList` / `comment`, `.getSQL()` in all
  app code. The import rules cover static imports, `export … from`, dynamic `import("…")`, `require("…")` and
  `import x = require("…")` when the specifier is a string literal (or a template literal without expressions). A
  computed specifier, an alias of `require`, `createRequire`, `process.getBuiltinModule`, aliased or destructured
  members and type-based cases are not seen. These rules are syntactic and interim; the type-aware forbidden-API
  checker is E29-02 (ADR-019 D-2 … D-7). `test/boundaries/persistence.test.ts` injects 22 violations; `test/boundaries/orm-types.test.ts` resolves every
  identifier and node type of shared, domain and application with the type checker and requires 0 references to a
  declaration of `drizzle-orm` (E29-01-AT02); the runtime tests record every D1 call made while composing.
- Tables come from migrations generated by drizzle-kit (`npm run db:generate`) and applied by wrangler
  (`npm run db:migrate:local`, ADR-016). Nothing creates tables at startup, and `drizzle-kit push` and Drizzle's
  migrator are not used (`npm run db:check` fails on the usual spellings of them; it is a static check, see below). A migration must not contain `DROP TABLE`, a rebuilt `__new_` table,
  `PRAGMA foreign_keys`, `REPLACE` or `DELETE` to be applied automatically (ADR-016 condition (3)).

## Optional Python compute (E11-02, ADR-009)

An app may add the compute-only Python service (KataStudio's `packages/starter-python`: FastAPI on `127.0.0.1`, no
database). The app works without it. To use it, a module declares an Inference Port in `application/ports.ts` and
implements it in `adapters/compute-http/` with `callCompute` (`packages/platform/compute/http-client.ts`) and a
client generated from the service's committed `openapi.json` by `scripts/compute/generate-client.ts`; the use-case
checks the result against the domain and only then stores it through a Drizzle repository. The composition root
passes `COMPUTE_URL` (a plain variable, `http://` on loopback only) and `fetch`; a missing or non-loopback value
gives `not-configured` at call time, never a startup failure. The service gets the request body only: no binding,
database setting or credential (DB-12). `test/fixtures/compute/README.md` is the reference.

## Web base (E38-02)

- `tsconfig.architecture.json` is the single Program for the dependency-rule analyzer (E16-01): it includes every
  rules source (`apps/*/src` and `packages/`), web and API alike. It is not a type check; `npm run typecheck` runs
  `tsconfig.json` (workerd) and `tsconfig.web.json` (browser) separately.
- The web code knows the server only through `import type { AppRouter } from "../../../api/src/router"`; the
  import is erased at build time (ADR-041 `arch/dep/web-type-only`). It calls `/api/trpc` on the same origin.
- Server state lives in TanStack Query, read and written through `trpc.<module>.<procedure>.queryOptions()` /
  `mutationOptions()` (`@trpc/tanstack-react-query`). A mutation writes its result into the cached list
  (`upsertListItem`) instead of fetching the list again.
- `SessionQueryBoundary` gives each signed-in user a new QueryClient: on a change of user id the previous cache is
  cleared and nothing renders until the new client is in place. The auth module (E33-01) supplies the user id.
- A 401 from the API dispatches `kata:trpc-unauthorized`; `AppShell` with a `signInPath` moves there, keeping the
  previous page in the history state (not in the URL). Nothing is stored in browser storage.

## Error contract

- tRPC: failures keep tRPC's shape. `data.applicationCode` carries the application code (`VALIDATION_ERROR` for
  invalid input, with `data.details` per field), and internal failures are a fixed `500` with
  `"An internal server error occurred."`, without stack, details or cause.
- Other routes: `{ "error": { "code", "message", "details"? } }` with the status of the failure.
- Application failures (`packages/shared/application-errors.ts`) map to HTTP: validation 400, unauthorized 401,
  forbidden 403, not_found 404, conflict 409, too_large 413, unavailable 503 (500 through tRPC).

## Scripts contract (E09-04, ADR-021)

The names below are the contract between the app, Studio and Claude Code. Run them with `npm run <name>`. Exit
codes: 0 success, 1 failure (the message says what to do), 2 refused or not available in this template version
(nothing was done). Nothing here uses a Cloudflare account, a login or a remote resource; Wrangler always runs
through `scripts/wrangler.ts`, which allows only `dev`, `deploy --dry-run` and `d1 migrations list|apply --local`
(each with a fixed allow list of options: any other argument, including short options such as `-r`, `--no-*` and
`--x=false`, is refused with exit 2 before Wrangler starts)
and sets `WRANGLER_SEND_METRICS=false`, `WRANGLER_HIDE_BANNER=true` and `CLOUDFLARE_CF_FETCH_ENABLED=false`
(ADR-016 condition (6)).

| Script | What it does | Output |
|---|---|---|
| `dev` | API in `wrangler dev` (workerd, local D1) on `127.0.0.1:$KATA_API_PORT` (8787) and the web app in Vite on `127.0.0.1:$KATA_WEB_PORT` (5173), also forwarded from `[::1]`. Vite proxies `/api` and `/health` to the API, accepts only loopback Host names and loopback CORS origins. The API itself also answers 403 `FORBIDDEN_HOST` to any Host other than `localhost`, `*.localhost` or an IP address (DNS rebinding, `packages/platform/http/loopback-host.ts`). Stops on Ctrl+C / SIGTERM | `Ready: http://localhost:5173/ …` (the web port) once `/health` answers through the proxy. Exit 1 before starting anything on a wrong Node.js version, a malformed port or a port in use (the message names the variable to change) |
| `build` | `wrangler deploy --dry-run --outdir dist` (bundles locally, uploads nothing), then the web bundle into `dist/web`, then the CSS layer check of the entry and of `dist/web` (`scripts/check-css-layers.ts`) | `dist/` |
| `typecheck` | Native TypeScript 7 by its path (`node node_modules/@typescript/native/bin/tsc -p …`) on every tsconfig except `tsconfig.architecture.json` | tsc diagnostics |
| `lint` | ESLint, no warnings allowed | ESLint report |
| `test` | All Vitest projects (`workers`, `unit`, `boundaries`, `quality`, `contract`, `web`) | Vitest report |
| `db:generate` | drizzle-kit 1.0.0-rc.6 (`drizzle.config.ts`) writes `migrations/<UTC time>_<name>/migration.sql` and `snapshot.json` from `apps/api/src/db-schema.ts`. Options: `--name <name>`, `--custom` (empty migration for hand-written SQL), `--hints <json>` / `--hints-file <path>`, `--json`. Waits for the next second rather than reuse the newest folder's time prefix | `Generated …` or `No schema changes: nothing generated.`; a migration that will not be applied automatically is said so, with the lines. Exit 2 (nothing written) when drizzle-kit needs hints: the unresolved changes are printed |
| `db:check` | Without a database: folder layout, no two migrations with the same time prefix, the snapshot chain, `drizzle-kit check`, no schema change left ungenerated, and no `drizzle-kit push` (or another drizzle-kit database command, its bin path or its programmatic API outside `scripts/db/lib/drizzle-kit.ts`), Drizzle migrator or DDL in `apps/` / `packages/`. It reads package.json scripts and the files they name, every JS/TS file of the app (parsed: comments ignored, strings over several lines, `+`, templates and array elements read as one command) and shell / Python / Makefile files. A static check, not a sandbox: names built at run time are not seen | `db:check: … no problem found.` or one line per problem with its place (`package.json#scripts.<name>`, `<file>:<line>`); `--json` |
| `db:status` | Reads the local D1 database read-only: applied and pending migrations (in Wrangler's order), whether each pending one is applied automatically, the difference between the schema the newest snapshot declares and the database (tables, columns, indexes), and schema changes not generated yet. `--json` for tools, `--persist-to <dir>` | Exit 0 with the state (pending included). Exit 1 with `"status": "unknown"` when the database cannot be read: never reported as "nothing to apply" |
| `db:migrate:local` | Checks the history, reads the pending migrations, then `wrangler d1 migrations apply DB --local`. A pending migration with `DROP TABLE`, a rebuilt `__new_` table, `PRAGMA foreign_keys`, `REPLACE` or `DELETE` (other than a foreign key's `ON DELETE`) is not applied unless named: `--allow-flagged <id>` (ADR-016 condition (3), interim rule until the danger rules of E27-01) | Wrangler's table of applied migrations, or `No migrations to apply.`; exit 2 (nothing applied) for an unnamed flagged migration; exit 1 when the database is unknown |
| `architecture:check` | Reserved (the dependency-rule analyzer); `typecheck` and `lint` check the layer boundaries meanwhile | exit 2 |
| `deps:check` | `node scripts/check-dependencies.mjs`: `package.json` and `package-lock.json` against `dependency-allowlist.json` (exact versions, sections, overrides, peer ranges, forbidden packages, dated exceptions; see "Dependency allowlist"). Offline, needs no `npm ci` | one line per unapproved dependency, exit 1; exit 2 when the allowlist or a manifest cannot be read |
| `storybook`, `build-storybook`, `test:storybook` | Storybook dev server on 127.0.0.1:6006, static build, stories as browser tests | see "Quality setup" |
| `test:e2e` | Playwright E2E suite in headless Chromium against the dev stacks it starts on loopback | see "E2E and API mocks" |

Extra arguments go after `--`, e.g. `npm run db:status -- --persist-to /tmp/state` (the tests use their own state
directory). `test/contract/` checks the names, the commands, the reserved exit codes, the guards, `npm run dev` and
the db scripts on temporary copies of the app and temporary local databases (`db-scripts.test.ts`, with a recording
proxy that refuses and counts every outbound request: none is made). The package has no lifecycle script (`install`, `prepare`, `pre*`,
`post*`), and `.npmrc` keeps dependency install scripts off.

```sh
npm ci                    # once
npm run dev               # open http://localhost:5173/
npm run db:generate -- --name add_notes   # after changing a module's schema
npm run db:migrate:local  # apply the migrations to the local D1 database (.wrangler/state)
npm run db:status         # what is applied, what is pending, and how the database differs
npx playwright install chromium   # once, for the story tests and the E2E suite
```

## Dependency allowlist (E38-04, ADR-031)

`npm run deps:check` rejects a direct dependency that `dependency-allowlist.json` does not list in `packages`, one
it lists as `excluded`, one in `forbidden` (another router such as TanStack Router, another state library such as
Zustand, the old UI: shadcn/ui, the Digital Agency design system), a version other than the exact pinned one (an
npm alias must be `npm:<alias_of>@<version>`), a section other than its `dependency_type`, an `overrides` entry the
allowlist does not inherit or add, a lockfile that is out of date or installs another version, and a
`peer_constraints` pair whose installed peer is outside the range in the lockfile. A package of the project itself
(`file:`, `workspace:`, a workspace name) is not checked. Direct dependencies include `peerDependencies`: npm 7 and
later installs a project's own peers, so a declared peer gets the same checks and, as no allowlisted package has
`dependency_type` `peerDependencies`, fails unless an exception names it. CI runs it before `npm ci`.

To add a dependency, follow ADR-031 (reason, compatibility, license, tests) and change the allowlist, `package.json`
and the lockfile in one pull request. A temporary exception goes in `exceptions`:

```json
{ "name": "some-package", "version": "1.2.3", "dependency_type": "dependencies",
  "reason": "why, and the issue that removes or approves it", "approver": "role or account name", "expires": "2027-01-31" }
```

It allows that one declaration through the `expires` day (UTC); after it the check fails until the dependency is
removed or the exception is renewed. A `forbidden` package cannot be excepted. This is a quality rule of the
template, not a security boundary (design §26.6).

## Quality setup (E38-03)

All versions are fixed by `dependency-allowlist.json` (ADR-031).

- TypeScript: `tsc` is the native TypeScript 7 (`@typescript/native`); ESLint (typescript-eslint) uses the
  TypeScript 6 API (`typescript`, an alias of `@typescript/typescript6`, which every `typescript` peer resolves to
  through `overrides`).
- tsconfig files: `tsconfig.json` (Workers code), `tsconfig.inner.json` (inner layers), `tsconfig.test.json`
  (workerd tests), `tsconfig.node.json` (tool configs and Node tests), `tsconfig.web.json` (web app code, DOM,
  `skipLibCheck: false`), `tsconfig.web-test.json` (web tests), `tsconfig.storybook.json` (`.storybook` and stories,
  `skipLibCheck: true`, because Storybook's own type definitions fail to check), `tsconfig.web-fixture.json` (the
  booking fixture's screens and the web tests that serve its API, `skipLibCheck: true`: their `AppRouter` reaches
  the fixture's Drizzle adapter, and the drizzle-orm 1.0.0-rc.6 type definitions fail to check on their own).
- Server files that the web code reaches through `import type { AppRouter }` are part of the web Program, so they
  must also pass its options (e.g. no constructor parameter properties under `erasableSyntaxOnly`).
- ESLint: type-aware typescript-eslint everywhere, plus React hooks, fast-refresh and browser globals for
  `apps/web`, the fixtures' `apps/web`, `test/web` and `.storybook`.
- Vitest projects (`vitest.config.ts`): `workers`, `unit`, `boundaries`, `quality`, `contract` (E09-04), `web` (jsdom,
  `test/web/setup.ts` registers the jest-dom matchers and gives each test a fresh query cache, English messages
  and an online browser). Stories run through `vitest.storybook.config.ts`
  (`@storybook/addon-vitest`, `@vitest/browser-playwright`).
- Storybook 10 (`.storybook/`): React + Vite with the docs, a11y (`test: "error"`) and vitest addons. Stories are
  read from `apps/web/src` and `test/web`.
- CSS: Tailwind CSS v4 through PostCSS (`postcss.config.mjs`). The Storybook preview loads the app's CSS entry
  (`apps/web/src/ui/app.css`) first, like the app.
- `storybook dev` checks storybook.js.org for a new version once a day unless `--no-version-updates` is given
  (telemetry settings do not stop it). The `storybook` script passes it; keep it when you change the script.
- Use only `storybook dev` and `storybook build` (the npm scripts). Other Storybook subcommands (`--version`, `add`,
  `upgrade`, `init`, …) download `@storybook/cli` or `create-storybook` through npx, outside the lockfile.
- `test/web/probe/` is a small component with a test and stories that exercise all of the above. It is not app code.

## E2E and API mocks (E38-06)

- `npm run test:e2e` runs `playwright.config.ts` with Playwright 1.65.1 (the `playwright` package already pinned for
  the story tests; its runner is `playwright/test`, so there is no separate `@playwright/test`), headless Chromium,
  one worker, English locale. Two projects, each against a dev stack on 127.0.0.1 that Playwright starts and stops:
  - `starter`: `npm run dev` (`scripts/dev.ts`) on ports 5273 / 8887 (`KATA_E2E_STARTER_WEB_PORT`,
    `KATA_E2E_STARTER_API_PORT`): the welcome screen, `/health` through the web server, no request to another
    origin, nothing stored in the browser.
  - `crud-fixture`: the booking fixture (`test/fixtures/booking`) on `test/e2e/fixture-stack.ts`, built like
    `npm run dev`: the fixture API in `wrangler dev` (workerd, a local D1 database in a new temporary directory,
    removed on exit; tables from the fixture's DDL) and its screens in Vite with the starter's web config, on ports
    5274 / 8888 (`KATA_E2E_FIXTURE_WEB_PORT`, `KATA_E2E_FIXTURE_API_PORT`). Create → list → update → delete through
    the screens, each step checked after a reload; a rejected input; a slow API (loading state); an unreachable API.
  The default ports differ from `npm run dev`, so a dev server you keep open does not collide; a port in use is an
  error, never reused.
- `KATA_E2E_SERVERS=external npm run test:e2e` starts nothing and uses `npm run dev` on `KATA_WEB_PORT` (5173) and
  `node test/e2e/fixture-stack.ts`. When one of them does not answer `/health`, the run stops before any test with
  a message naming the command to start (`test/e2e/global-setup.ts`, checked by `test/contract/e2e.test.ts`).
- Every test keeps a trace in `test-results/e2e/<test>/trace.zip` (`npx playwright show-trace <file>`) and the HTML
  report goes to `playwright-report/`. Both are ignored by git. `node test/e2e/scan-artifacts.ts --require-trace
  test-results playwright-report` fails when no trace was saved or when the output contains the run's canary
  (`KATA_E2E_CANARY`) or key-shaped text. It decodes base64 `data:` URIs and unpacks zips, so the report's data
  (embedded in `index.html` as a base64 zip) is searched too, and a zip it cannot unpack is a failure. With
  `KATA_E2E_CANARY` set, `test/e2e/fixture-stack.ts` gives the canary to the fixture API as a secret binding (an env
  file in its temporary directory) and to its web server as `VITE_KATA_E2E_CANARY`; `KATA_E2E_CANARY_LEAK=1` makes
  the fixture API send it back in a response header, a deliberate leak the scan must find. CI runs the suite with a
  canary, keeps the traces and report only when the scan passes (and otherwise withholds the E2E log from the logs
  artifact), and runs that negative run.
- API mocks for component tests: MSW 3 (`msw/node`). `test/web/setup.ts` starts `test/web/mocks/server.ts` for the
  `web` project with `onUnhandledFrame: "error"` (a request no handler answers fails), and resets the handlers after
  each test. `test/web/mocks/trpc.ts` answers the app's own tRPC client per procedure in the tRPC wire format
  (`trpcHandlers({ "booking.list": () => ok([...]) })`, `trpcError(code, httpStatus)`, `{ delayMs }` for loading
  states). The mocks live under `test/web/`, not `apps/web/src/mocks/`: `apps/web/src` is the `web` layer of
  `architecture/rules.json`, whose allowed packages do not include msw. Tests that serve the fixture API in-process
  (`test/web/fixture-api.ts`) replace `fetch` themselves and bypass MSW.

Everything runs locally. No Cloudflare account, login or remote resource is used.
