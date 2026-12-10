# Booking fixture (E10-02, E09-05)

A small module with a port, laid out as an app root, to show and test the boundaries of ADR-041 (E10-02) and the
persistence base with a full CRUD on the local D1 (E09-05: create, get, list, update, cancel, delete):

| Path | Layer | Role |
|---|---|---|
| `packages/modules/booking/domain/booking.ts` | domain | States, values, errors and operations, declared with `packages/shared/domain-kit.ts` (ADR-007). Pure: no package, no I/O, no clock |
| `packages/modules/booking/application/ports.ts` | application | `BookingRepository` and the deps of the use-cases, in domain types only |
| `packages/modules/booking/application/*-booking(s).ts` | application | Use-cases (create, get, list, update, cancel, delete, history, summary). They return `Result` values; a port that throws becomes `storage-unavailable` |
| `packages/modules/booking/adapters/drizzle-booking-repository.ts` | adapter | The port on Drizzle (D1). `reschedule` is a receipt-gated `db.batch` (booking update + change record + guard), `remove` a two-statement `db.batch`, `findHistory` a LEFT JOIN, `summarize` COUNT / SUM / COUNT DISTINCT read in one `db.batch` (E29-01). Wrapped with `withPersistenceErrors` |
| `packages/modules/booking/adapters/booking-mapper.ts` | adapter | Rows → domain values and read models (history, summary). The row types stay in the adapters |
| `packages/modules/booking/adapters/in-memory-booking-repository.ts` | adapter | The port in memory, for tests |
| `packages/modules/booking/adapters/schema.ts` | adapter | The tables: `bookings`, `booking_changes` (one row per update, FK to `bookings`) and the guard table `booking_mutation_receipts` |
| `packages/modules/booking/adapters/router.ts` | http-adapter | tRPC procedures calling the use-cases; failures become application errors |
| `packages/modules/booking/contracts.ts` | contracts | Zod input and output |
| `packages/modules/booking/index.ts` | module-public | The public entry (see "Public entry") |
| `apps/api/src/composition.ts` | composition | D1 binding → Drizzle → adapter → port. Runs no query |
| `apps/api/src/router.ts`, `apps/api/src/db-schema.ts` | api-router, db-schema | Aggregation of the routers and the tables |
| `packages/modules/booking/test/` | (tests) | Domain and use-case tests (Node, `*.unit.test.ts`), the adapter contract with the E10-02 scenario and the E09-05 CRUD scenario, the E29-01 JOIN / aggregation scenario (`query-scenario.ts`), the PersistenceError contract, the batch tests and the DDL check (workerd, local D1) |
| `apps/web/src/routes.tsx`, `app.tsx` | web | Screens of the module (E38-02): route table and the app below the router |
| `apps/web/src/pages/` | web | List with create form and cancel, booking detail, sign-in placeholder (the 401 target) |
| `apps/web/src/lib/trpc.ts` | web | tRPC client and options proxy bound to this app's `AppRouter` (type import only) |

The list screen calls the same `booking.list` query as the API tests (`application/list-bookings.ts`,
`BookingRepository.list(limit)`, ordered by slot and id in both adapters), without input, so it shows the first
`MAX_LIST_LIMIT` (100) bookings. The screens are tested in `test/web/fixture-app.test.tsx` against this router
served in-process by the starter's Hono app with the in-memory adapter, and type-checked by
`tsconfig.web-fixture.json` (see the starter README, "Quality setup").

It is a fixture, not part of the template: the generated app does not ship example business tables or data
(design doc v0.10 §3, Drizzle / Local D1: "例示CRUDはfixtureに分離し架空業務データを初期投入しない").

The CRUD fixture of E09-05 is this fixture (the issue's `tests/fixtures/crud-booking/` is not created): one example
module covers both the boundaries and the persistence base. `test/crud-fixture.test.ts` runs the CRUD through the
typed tRPC caller and over HTTP. There are no migrations here: `test/d1-table.ts` creates the tables from DDL that
mirrors `schema.ts`, and `booking-repository.test.ts` compares it with the Drizzle schema column by column.

## Shims

The files under `packages/shared/`, `packages/platform/`, `apps/api/src/bindings.ts` and the web base files
(`apps/web/src/lib/{query-client,trpc-client,cache,query-status,error-message,app-shell}`, `i18n/config.ts`,
`pages/not-found.tsx`) here only re-export the starter's own files of the same path, so the module imports them exactly as it would inside an app
(`../../../shared/result`). They are not part of the example.

## Public entry

`index.ts` exports by name only what the outside wires or reads: the router factory (api router), the Drizzle
adapter factory and the deps / port types (composition root), and the table (db-schema, or the schema of a module
that references it). It does not export domain operations, use-cases or the in-memory adapter, and does not use
`export *`. Another module calls this one through a port of its own that the composition root binds to a function
exported here.

## Checks

- `npm run typecheck` includes `tsconfig.inner.json`: shared, domain and application compile without Workers types
  and with every package import resolving to `architecture/no-external-packages.ts` (an error).
  The type check does not see a relative path into `node_modules` (`../../../../node_modules/drizzle-orm`) or a
  `/// <reference types|lib>` directive (which brings in Workers or DOM types despite `types: []`).
- `npm run lint`: `no-restricted-imports` (packages, absolute paths, any path through `node_modules`, outer layers),
  `no-restricted-syntax` and `@typescript-eslint/triple-slash-reference` (no `types`, `lib` or `path` reference) for
  the inner layers (interim, until the rule analyzer of E16-01). ESLint is the check that covers every case.
- `test/boundaries/inner-layers.test.ts` injects 13 violations (drizzle-orm, hono, `Request`, an adapter import,
  relative paths into `node_modules`, an absolute path, triple-slash references) into a copy of the template. ESLint
  fails for all but the bare `Request` global (which tsc catches); tsc fails for 9 and is pinned to pass for the 4
  cases it cannot see.
