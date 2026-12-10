# kata-starter

The template of a KataStudio generated app. This version holds the API base (a Hono app on Cloudflare Workers,
run locally with workerd, tRPC procedures with Zod input/output, the error contract and the composition root) and
the web base (React Router in declarative mode, TanStack Query, the tRPC client, i18next), without UI components.
Persistence, authentication, the welcome screen, the design system and the quality setup are added by later steps.

## Layout (ADR-041)

| Path | Role |
|---|---|
| `apps/api/src/index.ts` | Workers entry |
| `apps/api/src/app.ts` | Hono assembly: `/health`, `/api/trpc/*`, error handlers |
| `apps/api/src/router.ts` | All module routers and the `AppRouter` type |
| `apps/api/src/composition.ts` | Composition root: bindings to adapters and ports (no queries) |
| `apps/api/src/bindings.ts` | Workers bindings (`DB`: local D1) |
| `apps/web/src/main.tsx`, `app.tsx` | Browser entry (i18n, `BrowserRouter`) and the app below the router |
| `apps/web/src/routes.tsx` | Static route table (`docs/framework/conventions.md` C1) |
| `apps/web/src/lib/trpc.ts` | The app's tRPC client and TanStack Query options proxy (`import type { AppRouter }` only) |
| `apps/web/src/lib/` | `trpc-client.ts` (transport, 401 notification), `query-client.ts`, `session-query-boundary.tsx` (one cache per user), `cache.ts` (writes after a mutation), `query-status.tsx` (loading / offline / error), `use-unauthorized-navigation.ts`, `app-shell.tsx` |
| `apps/web/src/i18n/` | i18next setup and messages (ja, en) |
| `packages/modules/<context>/` | A module: `domain/`, `application/`, `adapters/` (incl. `router.ts`), `contracts.ts`, `index.ts` |
| `packages/platform/` | Technical base: tRPC init and error mapping, HTTP error contract, D1 connection, input parts |
| `packages/shared/` | Pure shared types: `result.ts` (`Result`), `domain-kit.ts` (type-only markers of domain elements, ADR-007), application errors, text values |
| `test/fixtures/booking/` | Example module with a port (domain, use-cases, Drizzle and in-memory adapters, composition) and its screens (`apps/web`: list, create, cancel, detail). A fixture, not shipped |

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

## Scripts

```sh
npm ci            # .npmrc keeps dependency install scripts off
npm run typecheck
npm run lint
npm test          # API and adapters inside workerd with a local D1 database; domain and use-cases in Node
                  # without I/O (*.unit.test.ts); boundary checks on a copy of the template (test/boundaries);
                  # web base and the fixture's screens in jsdom against the fixture API in-process (test/web)
npm run build     # wrangler deploy --dry-run --outdir dist (bundles locally, uploads nothing), then the web
                  # bundle with Vite into dist/web
```

Everything runs locally. No Cloudflare account, login or remote resource is used.
