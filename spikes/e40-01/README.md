# E40-01 spike: credential boundary of a local Studio

Throwaway measurement code. Not an npm workspace and not product code. No dependencies (Node 26 built-ins and
the system `python3` / `sandbox-exec` only). The report is `docs/spikes/E40-01.md`; the launcher x asset matrix
is `docs/security/credential-boundary-evidence.md`.

- `lib/scrubbed-spawn.mjs`: prototype spawn helper for the children Studio supervises (dev server, test runner,
  analyzer, install). Allowlist environment, refuses credential-looking names in `extraEnv`, refuses Studio
  secret values, no `shell: true`.
- `lib/canary.mjs`: random fake secrets per run, a fake HOME with `~/.claude/.credentials.json` (mode 0600).
  The real `~/.claude` is never touched.
- `fixtures/child-probe.mjs`: stand-in for hostile code in a supervised child. Reads its env, a grandchild's
  env, the fake credential file, other processes' env (`ps -E` and sysctl `KERN_PROCARGS2` via
  `fixtures/procargs.py`), appends to a fake "claude binary", and POSTs everything to a loopback receiver.
- `fixtures/deny-credentials.sb`: the spike's own Seatbelt test profile (not Claude Code's).
- `fixtures/home-block.sb` + `probes/normal-ops.mjs`: test plan "normal". Ordinary git/npm/node commands under a
  spike-written profile shaped like Claude Code's home read block (home denied, project re-opened, optionally
  `~/.gitconfig` re-opened), each with an unsandboxed control. Not Claude Code's profile.
- `probes/environment.mjs`: `claude --version` and `stat` of credential / managed-settings / binary locations
  (no contents read, no Keychain query).
- `probes/children.mjs`: Studio-server stand-in x spawn variants (plain, scrubbed, npm run, Seatbelt,
  launcher variants). The user-shell stand-in holds every canary except the Studio launch token (Studio creates
  the token after it starts, so the shell that launched it never has it). `probes/seatbelt.mjs`: Seatbelt cases with unsandboxed controls.
  `probes/static-scan.mjs`: scan of `apps/` and `packages/` for credential access.
- `test/`: `node --test` unit tests of the helper, including a negative control.

```sh
cd spikes/e40-01
npm run all      # unit tests + all probes; writes results/*.json
```

Results contain booleans and canary NAMES only. Canary values are random per run and never written. Paths
under the home directory are written as `~` and the user name as `<user>`.
