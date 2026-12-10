# E29-07: ADR-019 db policy, prototype checker

Decision: `planning/src/adrs.txt` ADR-019 (generated to `docs/adr/ADR-019.md`). Not an npm workspace
(own `package.json` + `package-lock.json`; `node_modules/` is not committed). It is a **prototype** that
shows the ADR-019 rules can be decided mechanically from TypeScript types and the template text. The
production checker is E29-02 (ESLint rules), E29-04 (exception registry) and E29-05 (`db:policy`).

## Environment (2026-12-10)

| Item | Version |
|---|---|
| Node.js | v26.13.1 (runs `.ts` directly via type stripping; macOS) |
| TypeScript compiler API | `typescript` = `npm:@typescript/typescript6@6.0.2` (same alias as the repository root; `tsc6 -v` prints `Version 6.0.3`) |
| drizzle-orm | 1.0.0-rc.6 (ADR-016) |
| @cloudflare/workers-types | 5.20261123.1 (same as spikes/e09-03) |

## Commands

```sh
cd spikes/e29-07
npm ci --ignore-scripts
npm test                                              # node --test test/*.test.ts (20 tests)
node src/cli.ts fixtures/app --today 2026-12-10       # JSON findings, exit 1 when anything is not excepted
node tools/replay-e09-03.ts --write                   # re-applies the sql-form rules to E09-03's 90 classified uses
node node_modules/typescript/bin/tsc6 -p fixtures/app/tsconfig.json   # fixtures type-check (2 expected errors: missing driver types)
```

## Layout

- `src/sql-form.ts`: allowed `sql` tag forms (E = expression, K = constant) from the template text and the kind of each interpolation.
- `src/checker.ts`: type-aware walk (TypeScript program + checker): forbidden members of D1 bindings and Drizzle databases (allowlist), `sql.*` helpers, `sql` used as a value, driver imports, layer of `sql` fragments, interpolation kinds, unresolved cases (any/unknown casts, a database passed to a non-database parameter, computed keys, dynamic import, eval).
- `src/exceptions.ts`: exception registry v1 (`db-policy-exceptions.json`) validation and matching (file + ruleId + api).
- `fixtures/app/`: a small D1 + Drizzle app. Each negative line carries `// expect: <ruleId> ...`; the test requires the findings to equal the markers exactly. `src/persistence/limits.ts` lists constructs the checker does **not** detect (asserted).
- `results/fixture-run.json`: raw CLI output on the fixture (70 findings: 60 violation, 9 unresolved, 1 excepted; exit 1).
- `results/e09-03-replay.json`: sql-form verdicts for the 90 uses that E09-03 classified by hand. VideoQ is not type-checked here, so the interpolation kinds are a **textual guess** (`guessKind`); 4 texts were stored truncated at 160 characters and are not replayed.
- `results/test-run.txt`: raw `npm test` output.

Local only (ADR-050): no network at run time, no Cloudflare login, no credentials.
