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
npm test                                              # node --test test/*.test.ts (21 tests)
node src/cli.ts fixtures/app --today 2026-12-10       # JSON findings, exit 1 when anything is not excepted
node tools/replay-e09-03.ts --write                   # re-applies the sql-form rules to E09-03's 90 classified uses
node node_modules/typescript/bin/tsc6 -p fixtures/app/tsconfig.json   # fixtures type-check (2 expected errors: missing driver types)
```

## Layout

- `src/sql-form.ts`: allowed `sql` tag forms (E = expression, K = constant) from the template text and the kind of each interpolation.
- `src/checker.ts`: type-aware walk (TypeScript program + checker): forbidden members of D1 bindings and Drizzle databases (allowlist), `sql.*` helpers, `sql` used as a value, driver imports, layer of `sql` fragments, interpolation kinds, unresolved cases (any/unknown casts, a database passed to a non-database parameter, computed keys, dynamic import, eval).
- `src/exceptions.ts`: exception registry v1 (`db-policy-exceptions.json`) validation and matching (file + ruleId + api).
- `fixtures/app/`: a small D1 + Drizzle app. Each negative line carries `// expect: <ruleId> ...`; the test requires the findings to equal the markers exactly. `src/persistence/limits.ts` lists constructs the checker does **not** detect (asserted).
- `results/fixture-run.json`: raw CLI output on the fixture (95 findings: 82 violation, 12 unresolved, 1 excepted; exit 1).
- `results/e09-03-replay.json`: sql-form verdicts for the 90 uses that E09-03 classified by hand. VideoQ is not type-checked here, so the interpolation kinds are a **textual guess** (`guessKind`); 4 texts were stored truncated at 160 characters and are not replayed.
- `results/test-run.txt`: raw `npm test` output.
- `results/review-cases.txt`: raw output of `node tools/review-cases.ts` for the PR #310 review findings, before
  (checker at commit 032b2d1) and after the fix. It shows what Drizzle renders for JS escapes. The `sql` tag
  builds its chunks from the cooked strings, so `'\x27); DELETE FROM users; --'` renders as
  `lower(''); DELETE FROM users; --')`. The old checker found nothing on any of the 14 review-case lines
  (escapes, `.getSQL()`/`.append()`, `process.getBuiltinModule`, `createRequire`, `module.require`,
  `import x = require`). The new checker reports every one of them.

## Review fixes (PR #310)

- `sql` templates: the lexical rules now run on the **cooked** strings (what Drizzle receives), and any
  backslash in the source text is rejected (`sql-forbidden-token`, api `token:\`). A template with an
  invalid escape, whose cooked value is undefined, is rejected too.
- Subqueries: `.getSQL()` and `SQL.append()` declared by drizzle-orm are `sql-helper`. Without that rule
  a select builder could be turned into an `SQL` value, which is indistinguishable by type from an allowed
  `SQL` interpolation. A select builder, `Subquery` or table interpolated directly is still `sql-interpolation`.
  E09-03 replay: all 35 allowed uses have only `column`/`primitive` interpolations, so no verdict changed.
- Module loaders: `import x = require(...)`, `require`/`module.require`, `process.getBuiltinModule(...)`
  and `createRequire(...)(...)` with a literal are checked as imports. With a non-literal they are `unresolved`.
  A loader name used as a value (aliased, passed, or a `createRequire` result kept in a variable) is also
  `unresolved`. A computed name, or a loader reached through an untyped value, is a documented limit
  (`limits.ts`, ADR-019 D-7).

Local only (ADR-050): no network at run time, no Cloudflare login, no credentials.
