# E10-04: domain declaration conventions and Koyuki (ADR-007)

Report: `docs/spikes/E10-04.md`. Decision: `planning/src/adrs.txt` ADR-007 (generated to `docs/adr/ADR-007.md`).
Not an npm workspace (own `package.json` + `package-lock.json`; `node_modules/` is not committed). Throwaway
spike code: the production extractor is E15-01, the template kit is E10-02 / E35-01.

## Environment (2026-12-10)

| Item | Version |
|---|---|
| Node.js | v26.13.1 (runs `.ts` directly via type stripping), npm 11.20.0, macOS 26.5 arm64 |
| TypeScript compiler API | `ts6` = `npm:typescript@6.0.3` (ADR-052 alias form) |
| koyuki | 1.1.0 (tarball shasum `89adf821bf3b57778485388370df674b853e8cc7`, tag v1.1.0 = `55cc4c38e02c09cf323a66de615759bde120e517`) |
| react | 19.3.1 (koyuki peer `^19.3.0`; same version as `packages/starter/dependency-allowlist.json`) |

## Commands

```sh
cd spikes/e10-04
npm ci --ignore-scripts
npm run typecheck                   # tsc (TS 6.0.3) over src, test, the five approach fixtures and c-marker-transitions: 0 errors
npm test                            # 11 tests (results/test-run.txt)
node src/measure.ts --write         # results/measure.json (scores + transitionEdges)
node src/koyuki-facts.ts --write    # results/koyuki-facts.json (reads node_modules/koyuki and coexist/package-lock.json)
cd coexist && npm install --package-lock-only --ignore-scripts   # regenerates the coexistence lockfile (never installed)
```

## Layout

- `fixtures/<approach>/packages/modules/booking/domain/`: the same booking domain (14 intended elements, 6
  exported non-elements, 4 expected transition candidates; `src/truth.ts`) written for each convention, in the
  ADR-041 module layout:
  - `a-dir`: directory convention only (`domain/{entities,values,states,errors,operations}/`)
  - `b-union`: discriminated union + naming/shape heuristics (rules fixed in `src/extract.ts` before the run)
  - `c-marker`: type-only marker kit `packages/shared/domain-kit.ts` (`Entity`, `ValueObject`, `State`,
    `DomainError`, `Operation`), recognised by the identity of the resolved declaration. The same fixture is also
    scored with `c-marker-by-name` (markers matched by identifier text) to show why identity matters
  - `d-registry`: explicit registration file `domain/model.ts` (type-only)
  - `e-koyuki`: operations written with `koyuki/core` `workflow(...).then(...)`; other types plain
- `fixtures/c-marker-transitions/`: edge cases of transition derivation (c-marker), expected results in
  `src/truth.ts` `TRANSITION_EDGES`: output/input unions and local aliases expand per member; an entity, a
  reference with type arguments, a type literal, `any` / `unknown` yield no edge but a `domain/transition/*`
  diagnostic; an input is a creation (`∅`) only when it is fully known and holds no state or entity
- `src/extract.ts`: static extractor (TS 6 classic API, nothing imported or executed)
- `src/measure.ts`: scoring against `src/truth.ts`
- `src/koyuki-facts.ts`: package facts (pins, runtime imports of each entry, allowlist membership, coexistence)
- `coexist/`: lockfile-only probe of koyuki next to react 19.3.1 and effect 4.2.1
