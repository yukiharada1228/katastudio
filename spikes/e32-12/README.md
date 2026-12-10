# E32-12 spike: module engine (plan / stage / commit, journal, IDE save races)

Throwaway measurement code for `docs/spikes/E32-12.md` (ADR-024, ADR-040). Not an npm workspace, not
product code, no dependencies (Node 26 built-ins only: `node:crypto`, `node:fs`, `node:sqlite`, `node:test`).

| file | what |
|---|---|
| `lib/plan.mjs` | Plan layer. `VirtualTree` records reads (with sha256) and writes in memory; `createPlan()` returns one plan object (preimage/postimage hashes, read-input hashes, contents, `baseRevision`, `planDigest` = sha256 of canonical JSON). `dryRunView()` is derived from that object only. `validateTarget()` rejects traversal, absolute paths, `.git`, secret files, reserved names, symlinked ancestors, case collisions; all comparisons are case- and NFC-folded and every segment must match the on-disk name exactly |
| `lib/apply.mjs` | Stage / Commit layers and recovery. Journal states `planned → prepared → applying → verifying → committed`, plus `aborted` and `recovery-required`. Four staging strategies (below). Cooperative lock `.studio/apply.mutex` (O_EXCL create) taken only after staging. `recover()` rolls back or rolls forward, and stops with `recovery-required` when a file holds content that is neither the preimage nor kata's postimage. It takes the lock before reading journals and skips journals whose owner may still be running. Rollback restores with move-aside + verify + no-clobber link (`restore: 'rename'` keeps the original check-then-write restore for phase r only) |
| `modules/registry.mjs` | Fake registry: `auth@1.0.0`, `auth@1.1.0`, `storage@1.0.0` (each writes adapter files, edits `src/composition.ts` at an anchor, edits `package.json`, updates `.studio/modules.lock.json`), and `bulk` (N files, for timings) |
| `lib/fixture.mjs` | Fixture project: git repo, composition root, local SQLite file standing in for the local D1 DB, `.dev.vars` with a random canary |
| `cli.mjs` | `node cli.mjs <plan|apply|recover|inspect> --root <dir> ...`, JSON on stdout, exit codes 0/2/3/4/5 (design doc §22.2). `KILL_AT=<label>` makes it SIGKILL itself at that point |
| `writer.mjs` | Separate process standing in for an IDE save: in-place (`O_TRUNC` write) or atomic (temp file + rename), optionally fired by a signal file with a µs delay |
| `sandbox/claude-like.sb` | Seatbelt profile that mimics the **documented** write rules of Claude Code's sandboxed Bash tool (working dir + TMPDIR writable; protected paths such as `.claude/skills`, `.claude/settings.json`, `.git/config`, `.git/hooks`, `.vscode` not writable; signals only within the sandbox). It is not Claude Code's own profile |
| `sandbox/readonly-project.sb` | Project not writable at all (to show that dry-run writes nothing) |
| `phases.mjs` | Measurements (phase `r`: IDE saves during a rollback); results (local paths redacted) in `results/<phase>.json` |
| `test/engine.test.mjs` | Fast regression tests covering the Test Plan |

Staging strategies (`--strategy`):

| name | stage | commit per file |
|---|---|---|
| `rename` | `.studio/txn/<op>/stage/` | hash target, copy backup, `rename(staged, target)` |
| `aside` (default) | `.studio/txn/<op>/stage/` | `rename(target, backup)`, hash the moved file, `link(staged, target)` (no clobber: fails with EEXIST) |
| `tmpdir` | `$TMPDIR/kata-stage-*` | as `aside`; across volumes `link` fails with EXDEV and falls back to copy beside the target + `link` |
| `git` | `git hash-object -w` + a temporary index | check and back up all, then one `git checkout-index -f` |

```sh
cd spikes/e32-12
node --test test/                                 # 12 tests, ~6 s
WORK=<scratch dir> node phases.mjs a b d e f g i s # ~2 min
WORK=<scratch dir> C_TRIALS=150 node phases.mjs c  # IDE save race, ~8 min
WORK=<scratch dir> node phases.mjs h               # staging strategy timings, ~2.5 min (run alone)
WORK=<scratch dir> node phases.mjs x               # tmpdir staging on another volume (hdiutil image, no sudo)
WORK=<scratch dir> node phases.mjs r               # IDE saves during a rollback, ~2 min
```

Requires macOS (Seatbelt `sandbox-exec`, `hdiutil`), Node 26, git. No network, no Claude Code, no credentials.
