# E39-06 spike: Astryx 0.7.20 x Vite 8 (SWC) x Tailwind 4 (PostCSS) x Storybook 10

Throwaway measurement code. Not an npm workspace and not product code. The report is `docs/spikes/E39-06.md`.

Astryx, StyleX and Figtree are fetched from the npm registry on this PC. `node_modules`, build output
(`dist*`, `storybook-static`) and font files are never committed (ADR-032 DEC 10-11).

```sh
cd spikes/e39-06
sh run-all.sh          # clean install, type checks, builds, browser / dev / Storybook checks, CLI, peer cases
```

- `src/index.css`: the CSS entry in the contract form (`docs/design-system/astryx-contract.md` section 3).
  `src/index.wrong.css` and `src/index.bundle.css` are negative controls.
- `vite.config.ts`: `@vitejs/plugin-react-swc` + Tailwind through `postcss.config.mjs`. Switches:
  `CSS_VARIANT=contract|wrong|bundle`, `TW=vite`, `SOURCE_CONDITION=1`, `OUT=<dir>`, `RESOLVE_LOG=<file>`.
- `run.mjs`: builds the variants, serves them on 127.0.0.1 and inspects them in Chromium (layer order through
  the CSSOM, computed-style probes, theme switch, Dialog / DropdownMenu top layer, cross-origin iframe,
  platform font, simulated IME), the dev server and HMR, the Storybook build, and esbuild `conditions`.
- `check-layer-order.mjs` / `lib.mjs`: static check of the effective cascade layer order of built CSS, in the
  order each HTML page links its stylesheets, counting `@layer` inside `@media` / `@supports` / `@container`.
  `lib.test.mjs` is its self-test (`node --test lib.test.mjs`).
- `typecheck.mjs`: TS 7.0.2 and TS 6.0.2 over `tsconfig.json` (with and without `skipLibCheck`) and the split
  alternative (`tsconfig.app.json`, `tsconfig.node.json` with library checks, `tsconfig.storybook.json` without).
- `cli.mjs`: what `astryx component`, `init` (with its target options) and `template` write, in throwaway
  projects under `work/` with an empty `HOME` and the network blocked by `net-guard.mjs` (loaded through
  `NODE_OPTIONS` so child processes are guarded too), under `CI=1`, no variable, and `NO_UPDATE_NOTIFIER=1`.
- `cli-home.mjs`: what the CLI writes under `HOME` and when it starts its background workers (update check,
  Core download), for the project's copy and a global install (`npm install -g --prefix work/cli-home/prefix`).
- `peer.mjs`: `npm install --dry-run` with peer-mismatched versions.
- `postcss-probe.mjs`: `@tailwindcss/postcss` run directly with and without `optimize`.

Results are in `results/` (paths are relative or replaced by `<proj>`, `<home>`, `<spike>`).
