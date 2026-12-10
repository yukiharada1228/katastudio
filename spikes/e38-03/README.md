# E38-03 measurement: outbound network attempts of the starter's Storybook commands

Throwaway measurement code. Not an npm workspace and not product code. Results are in
`docs/framework/extraction-map.md` section 10.4.

```sh
# from the repository root, after `npm ci --ignore-scripts` in packages/starter
sh spikes/e38-03/measure.sh <out-dir>
```

- `net-guard-local.mjs`: preloaded through `NODE_OPTIONS=--import=…` so every Node process is guarded. Records
  each net connect, dns.lookup and fetch as JSON lines in `$NET_GUARD_LOG`; lets loopback, the unspecified
  addresses and this PC's own interface addresses through (the dev server binds and checks ports there) and blocks
  the rest. A browser launched by Playwright is not covered.
- `measure.sh`: runs `storybook dev --smoke-test` without and with `--no-version-updates`, `build-storybook` and
  `test:storybook` with `CI` unset (Storybook skips its update check when `CI` is set). The logs hold this PC's
  interface addresses, so they are not committed.
