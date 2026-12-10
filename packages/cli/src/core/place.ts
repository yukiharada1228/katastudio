// Stage and commit of `kata init` (E32-06): place a whole file tree into a directory that is missing or empty, so
// that a failure leaves nothing behind and nothing of the user's is ever overwritten.
//
// Why not the module engine's apply (ADR-024 Plan/Stage/Commit, E32-03): the engine's apply is for an existing
// project. It stages under `.studio/txn/<opId>/` of that project, swaps each target through a moved-aside preimage and
// keeps a journal so that a crash can be recovered next to the user's edits. kata init has no project yet and no
// preimage at all (every target must not exist), so the same guarantees come from two simpler steps, following the
// same principles (stage on the target's volume, verify hashes before commit, no-clobber commit, undo only what we
// moved):
// - Stage: every file is written with O_EXCL ('wx') under a fresh directory `.kata-init-<random>` on the same volume
//   as the target (next to a missing target, inside an empty one), then read back and checked against the plan's
//   postimage SHA-256.
// - Commit, missing target: one rename(2) of the staged directory to the target. It is atomic, and rename refuses a
//   target that has become a non-empty directory (ENOTEMPTY/EEXIST) or a file (ENOTDIR), so a concurrent writer's
//   files are never replaced.
// - Commit, empty target (typically the working directory, which must keep its inode): each top-level entry is moved
//   with no-clobber semantics (link(2)+unlink for a file, which fails with EEXIST; rename(2) for a directory after
//   checking the name is free, and rename refuses a non-empty directory). On any failure the entries already moved
//   are moved back (only when they are still the same inode) and the staging directory is removed.
// A crash (kill -9, power loss) between two moves of the empty-target case can leave some top-level entries and the
// staging directory; that is the residual risk (docs and ADR-023 FIND), detectable by the leftover `.kata-init-*`.
import { randomBytes } from 'node:crypto';
import { linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lstatOrNull, sha256 } from '../cli/fs-safe.ts';

export const STAGE_PREFIX = '.kata-init-';

export interface PlacedFile {
  /** Project-relative POSIX path (already validated). */
  path: string;
  bytes: Buffer;
  sha256: string;
}

export interface PlaceHooks {
  /** Tests only: called after staging and verification, before the commit. Throwing aborts the placement. */
  afterStage?: (stageDir: string) => void;
  /** Tests only: called before each top-level entry is moved (empty-target case). Throwing aborts the placement. */
  beforeMove?: (index: number, name: string) => void;
}

export type PlaceResult =
  | { ok: true }
  | { ok: false; reason: 'target-not-empty' }
  | { ok: false; reason: 'io-error'; code: string; leftovers: boolean };

const errnoCode = (e: unknown): string => {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : 'error';
};

function writeStage(stage: string, files: readonly PlacedFile[]): void {
  for (const f of files) {
    const abs = join(stage, ...f.path.split('/'));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, f.bytes, { flag: 'wx', mode: 0o644 });
  }
  for (const f of files) {
    const abs = join(stage, ...f.path.split('/'));
    const st = lstatSync(abs);
    if (!st.isFile() || sha256(readFileSync(abs)) !== f.sha256) throw Object.assign(new Error('staged file does not have its planned SHA-256'), { code: 'EVERIFY' });
  }
}

/**
 * Places `files` into `target`, which must be missing (its parent must exist) or an empty directory. Returns
 * target-not-empty when something appeared there meanwhile; nothing of it is changed.
 */
export function placeTree(target: string, state: 'missing' | 'empty', files: readonly PlacedFile[], hooks: PlaceHooks = {}): PlaceResult {
  const stage = join(state === 'missing' ? dirname(target) : target, `${STAGE_PREFIX}${randomBytes(6).toString('hex')}`);
  try {
    mkdirSync(stage, { mode: 0o755 });
  } catch (e) {
    return { ok: false, reason: 'io-error', code: errnoCode(e), leftovers: false };
  }
  const discardStage = (): boolean => {
    try {
      rmSync(stage, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  };

  try {
    writeStage(stage, files);
    hooks.afterStage?.(stage);
  } catch (e) {
    const clean = discardStage();
    return { ok: false, reason: 'io-error', code: errnoCode(e), leftovers: !clean };
  }

  if (state === 'missing') {
    try {
      renameSync(stage, target);
      return { ok: true };
    } catch (e) {
      const clean = discardStage();
      const code = errnoCode(e);
      if (clean && (code === 'ENOTEMPTY' || code === 'EEXIST' || code === 'ENOTDIR')) return { ok: false, reason: 'target-not-empty' };
      return { ok: false, reason: 'io-error', code, leftovers: !clean };
    }
  }

  const names = readdirSync(stage).sort();
  const moved: { name: string; ino: number; dir: boolean }[] = [];
  try {
    for (const [i, name] of names.entries()) {
      hooks.beforeMove?.(i, name);
      const src = join(stage, name);
      const dst = join(target, name);
      const st = lstatSync(src);
      if (st.isDirectory()) {
        if (lstatOrNull(dst) !== null) throw Object.assign(new Error('target entry exists'), { code: 'EEXIST' });
        renameSync(src, dst);
      } else {
        linkSync(src, dst);
        unlinkSync(src);
      }
      moved.push({ name, ino: st.ino, dir: st.isDirectory() });
    }
    rmdirSync(stage);
    return { ok: true };
  } catch (e) {
    const code = errnoCode(e);
    let clean = true;
    for (const m of moved.reverse()) {
      const dst = join(target, m.name);
      try {
        const st = lstatOrNull(dst);
        // Only our own entry goes back; anything else at that name is not ours to touch.
        if (st !== null && st.ino === m.ino && st.isDirectory() === m.dir) renameSync(dst, join(stage, m.name));
        else clean = false;
      } catch {
        clean = false;
      }
    }
    clean = discardStage() && clean;
    if (clean && code === 'EEXIST') return { ok: false, reason: 'target-not-empty' };
    return { ok: false, reason: 'io-error', code, leftovers: !clean };
  }
}
