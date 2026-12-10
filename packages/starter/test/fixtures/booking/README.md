# Booking fixture (E10-02)

A small module with a port, laid out as an app root, to show and test the boundaries of ADR-041:

| Path | Layer | Role |
|---|---|---|
| `packages/modules/booking/domain/booking.ts` | domain | States, values, errors and operations, declared with `packages/shared/domain-kit.ts` (ADR-007). Pure: no package, no I/O, no clock |
| `packages/modules/booking/application/ports.ts` | application | `BookingRepository` and the deps of the use-cases, in domain types only |
| `packages/modules/booking/application/*-booking.ts` | application | Use-cases. They return `Result` values; a port that throws becomes `storage-unavailable` |
| `packages/modules/booking/adapters/drizzle-booking-repository.ts` | adapter | The port on Drizzle (D1) |
| `packages/modules/booking/adapters/in-memory-booking-repository.ts` | adapter | The port in memory, for tests |
| `packages/modules/booking/adapters/schema.ts` | adapter | The table |
| `packages/modules/booking/adapters/router.ts` | http-adapter | tRPC procedures calling the use-cases; failures become application errors |
| `packages/modules/booking/contracts.ts` | contracts | Zod input and output |
| `packages/modules/booking/index.ts` | module-public | The public entry (see "Public entry") |
| `apps/api/src/composition.ts` | composition | D1 binding → Drizzle → adapter → port. Runs no query |
| `apps/api/src/router.ts`, `apps/api/src/db-schema.ts` | api-router, db-schema | Aggregation of the routers and the tables |
| `packages/modules/booking/test/` | (tests) | Domain and use-case tests (Node, `*.unit.test.ts`), the adapter contract (workerd, local D1) |

| `apps/web/src/routes.tsx`, `app.tsx` | web | Screens of the module (E38-02): route table and the app below the router |
| `apps/web/src/pages/` | web | List with create form and cancel, booking detail, sign-in placeholder (the 401 target) |
| `apps/web/src/lib/trpc.ts` | web | tRPC client and options proxy bound to this app's `AppRouter` (type import only) |

The module also has a `list` query (`application/list-bookings.ts`, `BookingRepository.list`, ordered by slot and
id in both adapters) for the list screen. The screens are tested in `test/web/booking-app.test.tsx` against this
router served in-process by the starter's Hono app with the in-memory adapter.

It is a fixture, not part of the template: the generated app does not ship example business tables or data
(design doc v0.10 §3, Drizzle / Local D1: "例示CRUDはfixtureに分離し架空業務データを初期投入しない").

## Shims

The files under `packages/shared/`, `packages/platform/`, `apps/api/src/bindings.ts` and the web base files
(`apps/web/src/lib/{query-client,trpc-client,cache,query-status,app-shell}`, `i18n/config.ts`,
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
