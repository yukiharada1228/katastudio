# E13-03 spike: analyzer type engine

Throwaway spike code (not a workspace package, not shipped). Report: `docs/spikes/E13-03.md`.

Compares four engines on the same input with one shared extractor (TS-shaped AST + checker) and one syntax-only
extractor:

| name | package (pinned in this folder's package-lock.json) | how it runs |
|---|---|---|
| `oxc` | `oxc-parser@0.162.0` + `oxc-resolver@11.25.0` | in-process (napi), no type checker |
| `ts6` | `typescript` = `npm:@typescript/typescript6@6.0.2` (resolves `typescript@6.0.3`) | classic Compiler API, in-process |
| `ts7-70` | `@typescript/native` = `npm:typescript@7.0.2` | `typescript/unstable/sync`, Go `tsc` child process over stdio |
| `ts7-71` | `@typescript/native71` = `npm:typescript@7.1.1-rc` | `typescript/sync`, Go `tsc` child process over stdio |

## Files

- `fixture/` hand-written app resembling the generated app (workspace package with `exports`, `@api/*` tsconfig
  path, 3-level barrel, type-only and inline `type` imports, re-export rename, `export * as`, dynamic import, import
  cycle, Hono routes incl. chained registration, tRPC router + client calls, Drizzle tables in object / callback /
  spread-helper form, discriminated unions of literals and of interfaces, Port/Adapter, a file with type errors and
  an unresolved import).
- `expected.json` ground truth for `fixture/` (reviewed entry by entry against the sources).
- `extract.mjs` runs one engine on one project and prints normalized JSON (`--order sorted|reverse|shuffle:<seed>`).
- `score.mjs` compares outputs with `expected.json`.
- `gen-large.mjs` generates synthetic projects (`10` modules = 104 files, `50` modules = 504 files) into `.gen/`.
- `run-all.mjs` runs every engine x input 10 times in fresh processes and writes `results/<os>-<arch>.json`.
- `results/` raw results committed with the report.

## Commands

```sh
cd spikes/e13-03
npm ci --ignore-scripts
node extract.mjs ts6 fixture            # or oxc | ts7-70 | ts7-71
node score.mjs expected.json results/fixture/{oxc,ts6,ts7-70,ts7-71}.json
node run-all.mjs 10                     # writes results/<platform>-<arch>.json
```

The extractors never import or execute the analyzed code. `extract.mjs` places a `typescript` package that throws on
load into the analyzed project's `node_modules` to show the analyzer only uses its own pinned engine.
