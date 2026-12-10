// Stage / Commit layers and recovery. Consumes a plan object produced by plan.mjs.
//
// planned   : journal written, nothing staged yet
// prepared  : postimages staged and verified outside the target paths, writability probed
// applying  : cooperative lock held, preimages re-verified, targets being replaced
// verifying : all targets replaced; checking targets == postimage and backups == preimage
// committed : done; lock released; staging removed
// aborted   : (spike addition) stopped before or during applying and fully rolled back / never started
// recovery-required : could not decide safely (a foreign edit was found); nothing more is changed
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { sha256, hashFileOrNull, writeFileDurable, fsyncDir, killPoint, EngineError, EXIT } from './util.mjs';
import { checkPlan } from './plan.mjs';

export const STRATEGIES = ['rename', 'aside', 'tmpdir', 'git'];
const STATE_DIR = '.studio';
const TXN_DIR = `${STATE_DIR}/txn`;
const LOCK_FILE = `${STATE_DIR}/apply.mutex`;

const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const now = () => new Date().toISOString();

// ---------------------------------------------------------------- journal

function txnPaths(root, opId) {
  const dir = path.join(root, TXN_DIR, opId);
  return { dir, journal: path.join(dir, 'journal.json'), backup: path.join(dir, 'backup'), stage: path.join(dir, 'stage') };
}

function writeJournal(root, j, state, extra = {}) {
  j.state = state;
  Object.assign(j, extra);
  j.history.push({ state, at: now() });
  writeFileDurable(txnPaths(root, j.opId).journal, JSON.stringify(j, null, 2));
}

/** Journals that reached "applying" or later and did not finish: the tree may be half-applied. */
export function pendingJournals(root, exceptOpId = null) {
  return readJournals(root).filter((o) => o.opId !== exceptOpId && ['applying', 'verifying', 'recovery-required', 'unreadable'].includes(o.state));
}

export function readJournals(root) {
  const dir = path.join(root, TXN_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((id) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, id, 'journal.json'), 'utf8'));
      } catch {
        return { opId: id, state: 'unreadable' };
      }
    })
    .sort((a, b) => (a.opId < b.opId ? -1 : 1));
}

// ---------------------------------------------------------------- cooperative lock

function pidState(pid) {
  try {
    process.kill(pid, 0);
    return 'alive';
  } catch (e) {
    if (e.code === 'ESRCH') return 'dead';
    return `unknown:${e.code}`; // EPERM: exists but not signalable, or a sandbox denies the signal
  }
}

export function acquireLock(root, opId, { waitMs = 2000, staleMs = 60_000 } = {}) {
  const p = path.join(root, LOCK_FILE);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const t0 = Date.now();
  const body = JSON.stringify({ pid: process.pid, opId, acquiredAt: now() });
  for (let attempt = 0; ; attempt++) {
    try {
      const fd = fs.openSync(p, 'wx', 0o600);
      fs.writeSync(fd, body);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      return { attempts: attempt + 1, waitedMs: Date.now() - t0, stolen: null };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let owner = null;
    let raw = null;
    let st = null;
    try {
      raw = fs.readFileSync(p, 'utf8');
      st = fs.statSync(p);
      owner = JSON.parse(raw);
    } catch {
      /* raced with release, or partially written: retry */
    }
    if (owner) {
      const ps = pidState(owner.pid);
      const age = Date.now() - st.mtimeMs;
      if (ps === 'dead' || (ps !== 'alive' && age > staleMs)) {
        // Steal only if the file still holds what we judged stale (narrows, does not close, the race).
        if (fs.readFileSync(p, 'utf8') === raw) {
          fs.rmSync(p, { force: true });
          return { ...acquireLock(root, opId, { waitMs: 0, staleMs }), stolen: { ...owner, pidState: ps, ageMs: Math.round(age) } };
        }
      }
    }
    if (Date.now() - t0 >= waitMs) {
      throw new EngineError('busy', EXIT.conflict, 'another kata operation holds the lock', { owner });
    }
    sleepMs(2 + Math.floor(Math.random() * 5));
  }
}

export function releaseLock(root, opId) {
  const p = path.join(root, LOCK_FILE);
  try {
    if (JSON.parse(fs.readFileSync(p, 'utf8')).opId === opId) fs.rmSync(p);
  } catch {
    /* already gone */
  }
}

export function readLock(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, LOCK_FILE), 'utf8'));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- preimage checks

function checkInputs(root, plan) {
  const conflicts = [];
  for (const r of plan.reads) {
    const h = hashFileOrNull(path.join(root, r.path));
    if (h !== r.sha256) conflicts.push({ path: r.path, kind: 'read-input-changed', expected: r.sha256, actual: h });
  }
  for (const c of plan.changes) {
    const h = hashFileOrNull(path.join(root, c.path));
    if (h !== c.preimageSha256) conflicts.push({ path: c.path, kind: 'preimage-mismatch', expected: c.preimageSha256, actual: h });
  }
  return conflicts;
}

// ---------------------------------------------------------------- staging

function missingDirs(root, rel) {
  const out = [];
  let d = path.posix.dirname(rel);
  while (d !== '.' && !fs.existsSync(path.join(root, d))) {
    out.unshift(d);
    d = path.posix.dirname(d);
  }
  return out;
}

/** Probe that the target directory accepts create+unlink. Creates and removes missing directories. */
function probeWritable(root, rel, opId) {
  const created = [];
  try {
    for (const d of missingDirs(root, rel)) {
      fs.mkdirSync(path.join(root, d));
      created.push(d);
    }
    const probe = path.join(root, path.posix.dirname(rel), `.kata-probe-${opId}`);
    fs.writeFileSync(probe, '', { flag: 'wx' });
    fs.rmSync(probe);
    return null;
  } catch (e) {
    return { path: rel, errno: e.code, syscall: e.syscall };
  } finally {
    for (const d of created.reverse()) fs.rmdirSync(path.join(root, d));
  }
}

function stage(root, plan, j, strategy, validate) {
  const tp = txnPaths(root, j.opId);
  const stageDir = strategy === 'tmpdir' ? fs.mkdtempSync(path.join(process.env.KATA_STAGE_TMP || os.tmpdir(), 'kata-stage-')) : tp.stage;
  j.stageDir = stageDir;
  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(tp.backup, { recursive: true });
  const diagnostics = [];
  plan.changes.forEach((c, i) => {
    if (c.contentBase64 !== null) {
      const content = Buffer.from(c.contentBase64, 'base64');
      const f = path.join(stageDir, String(i));
      fs.writeFileSync(f, content, { flag: 'wx', mode: 0o644 });
      if (sha256(fs.readFileSync(f)) !== c.postimageSha256) diagnostics.push({ code: 'stage-hash-mismatch', path: c.path });
      if (c.path.endsWith('.json')) {
        try {
          JSON.parse(content.toString('utf8'));
        } catch {
          diagnostics.push({ code: 'invalid-json', path: c.path });
        }
      }
    }
  });
  if (strategy === 'git') {
    const idx = path.join(tp.dir, 'git-index');
    const env = { ...process.env, GIT_INDEX_FILE: idx };
    plan.changes.forEach((c, i) => {
      if (c.contentBase64 === null) return;
      const oid = execFileSync('git', ['-C', root, 'hash-object', '-w', path.join(stageDir, String(i))], { encoding: 'utf8' }).trim();
      execFileSync('git', ['-C', root, 'update-index', '--add', '--cacheinfo', `100644,${oid},${c.path}`], { env });
    });
  }
  if (validate) diagnostics.push(...(validate(plan, stageDir) || []));
  return diagnostics;
}

// ---------------------------------------------------------------- commit primitives

function linkNoClobber(src, dst) {
  try {
    fs.linkSync(src, dst); // fails with EEXIST instead of replacing
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    // Cross-device staging (tmpdir strategy): copy beside the target, then link (still no clobber).
    const tmp = `${dst}.kata-xdev-${process.pid}`;
    fs.copyFileSync(src, tmp);
    try {
      fs.linkSync(tmp, dst);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return 'copied-xdev';
  }
  return 'linked';
}

class CommitConflict extends Error {
  constructor(detail) {
    super('conflict during commit');
    this.detail = detail;
  }
}

/** Replace one target. Returns nothing; throws CommitConflict when the preimage check fails. */
function commitOne(root, j, c, i, strategy, point) {
  const target = path.join(root, c.path);
  const backup = path.join(txnPaths(root, j.opId).backup, String(i));
  const staged = path.join(j.stageDir, String(i));
  for (const d of missingDirs(root, c.path)) fs.mkdirSync(path.join(root, d));
  if (strategy === 'rename') {
    // A1: check, copy a backup, then rename over the target. Window: between hash and rename.
    const h = hashFileOrNull(target);
    if (h !== c.preimageSha256) throw new CommitConflict({ path: c.path, expected: c.preimageSha256, actual: h });
    if (c.preimageSha256 !== null) fs.copyFileSync(target, backup);
    if (c.postimageSha256 !== null) fs.renameSync(staged, target);
    else fs.rmSync(target);
    return;
  }
  // A2 / B: move the current file aside atomically, check exactly what was moved, then link the
  // postimage in with no-clobber semantics.
  if (c.preimageSha256 !== null) {
    try {
      fs.renameSync(target, backup);
    } catch (e) {
      if (e.code === 'ENOENT') throw new CommitConflict({ path: c.path, expected: c.preimageSha256, actual: null });
      throw e;
    }
    point(`aside-${i}`);
    const h = hashFileOrNull(backup);
    if (h !== c.preimageSha256) {
      let restored = true;
      try {
        fs.linkSync(backup, target);
        fs.rmSync(backup);
      } catch {
        restored = false; // someone recreated the target meanwhile; keep both
      }
      throw new CommitConflict({ path: c.path, expected: c.preimageSha256, actual: h, restored });
    }
  }
  if (c.postimageSha256 !== null) {
    try {
      linkNoClobber(staged, target);
    } catch (e) {
      if (e.code === 'EEXIST') throw new CommitConflict({ path: c.path, kind: 'target-recreated' });
      throw e;
    }
  }
}

function commitGit(root, plan, j) {
  // C: check all preimages, back them up, then let git write the worktree files in one call.
  for (const [i, c] of plan.changes.entries()) {
    const target = path.join(root, c.path);
    const h = hashFileOrNull(target);
    if (h !== c.preimageSha256) throw new CommitConflict({ path: c.path, expected: c.preimageSha256, actual: h, index: i });
    if (c.preimageSha256 !== null) fs.copyFileSync(target, path.join(txnPaths(root, j.opId).backup, String(i)));
  }
  const paths = plan.changes.filter((c) => c.postimageSha256 !== null).map((c) => c.path);
  const env = { ...process.env, GIT_INDEX_FILE: path.join(txnPaths(root, j.opId).dir, 'git-index') };
  execFileSync('git', ['-C', root, `--work-tree=${root}`, 'checkout-index', '-f', '-q', '--', ...paths], { env });
  for (const c of plan.changes) if (c.postimageSha256 === null) fs.rmSync(path.join(root, c.path));
}

// ---------------------------------------------------------------- classification / rollback

/** Classify one change against disk: what is at the target and in the backup now. */
function classify(root, j, c, i) {
  const target = hashFileOrNull(path.join(root, c.path));
  const backup = hashFileOrNull(path.join(txnPaths(root, j.opId).backup, String(i)));
  const pre = c.pre;
  const post = c.post;
  if (post !== null && target === post) {
    if (pre === null) return 'applied';
    return backup === pre ? 'applied' : 'foreign-backup'; // in-place writer wrote into the moved-aside inode
  }
  if (post === null && target === null && pre !== null) return backup === pre ? 'applied' : 'foreign-backup';
  if (target === pre) return 'not-applied';
  if (target === null && pre !== null && backup === pre) return 'moved-aside';
  return 'foreign';
}

/** Put a moved-aside file back with no clobber. Returns false (and keeps it where it is) if the target was recreated. */
function putBack(aside, target) {
  try {
    fs.linkSync(aside, target);
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  }
  fs.rmSync(aside);
  return true;
}

/** Remove a moved-aside postimage, unless something wrote into it after we checked it. */
function dropOurs(aside, post) {
  if (hashFileOrNull(aside) === post) {
    fs.rmSync(aside);
    return true;
  }
  return false; // kept in the txn directory for the user
}

/**
 * Undo one change. `restore: 'aside'` (default) uses the same move-aside + verify + no-clobber link as
 * the commit, so a save that lands between classify() and here is kept: the target is moved aside, the
 * moved file must still be our postimage, and the preimage is linked back with no clobber.
 * `restore: 'rename'` is the original check-then-write rollback (rename the backup over the target /
 * unlink the target), kept only to measure it (phase r).
 * Returns the outcome: 'restored' | 'unchanged' | 'foreign-at-restore'.
 */
function restoreOne(root, j, c, i, cls, mode = 'aside', point = () => {}) {
  const target = path.join(root, c.path);
  const tp = txnPaths(root, j.opId);
  const backup = path.join(tp.backup, String(i));
  point(`restore-${i}`);
  if (mode === 'rename') {
    if (cls === 'applied') {
      if (c.pre !== null) {
        if (c.post === null) fs.linkSync(backup, target);
        else fs.renameSync(backup, target);
        fs.rmSync(backup, { force: true });
      } else fs.rmSync(target);
      return 'restored';
    }
    if (cls === 'moved-aside') {
      fs.linkSync(backup, target);
      fs.rmSync(backup);
      return 'restored';
    }
    return 'unchanged';
  }
  if (cls === 'moved-aside') return putBack(backup, target) ? 'restored' : 'foreign-at-restore';
  if (cls !== 'applied') return 'unchanged';
  let aside = null;
  if (c.post !== null) {
    aside = path.join(tp.dir, `rb-${i}`);
    try {
      fs.renameSync(target, aside);
    } catch (e) {
      if (e.code === 'ENOENT') return 'foreign-at-restore'; // deleted by someone since classify()
      throw e;
    }
    point(`restore-aside-${i}`);
    if (hashFileOrNull(aside) !== c.post) {
      putBack(aside, target); // a save landed after classify(): give it back (or keep it aside if recreated)
      return 'foreign-at-restore';
    }
  }
  if (c.pre !== null && !putBack(backup, target)) {
    if (aside) dropOurs(aside, c.post);
    return 'foreign-at-restore'; // target recreated by someone while it was aside; keep theirs and our backup
  }
  if (aside && !dropOurs(aside, c.post)) return 'foreign-at-restore';
  return 'restored';
}

function removeCreatedDirs(root, j) {
  for (const d of [...(j.createdDirs || [])].sort((a, b) => b.length - a.length)) {
    try {
      fs.rmdirSync(path.join(root, d)); // only if empty
    } catch {
      /* not empty or gone */
    }
  }
}

/**
 * Roll back every change of a journal. If classify() finds a foreign edit, nothing is touched. Otherwise
 * each change is undone with restoreOne(); a save that lands during the restore is kept and turns the
 * result into ok: false (the other changes are still undone, so only that file differs from the preimage).
 */
function rollback(root, j, { skip = -1, restore = 'aside', point = () => {} } = {}) {
  const classes = j.changes.map((c, i) => ({ path: c.path, class: i === skip ? 'conflict-left-to-user' : classify(root, j, c, i) }));
  const foreign = classes.filter((x) => x.class.startsWith('foreign'));
  if (foreign.length) return { ok: false, classes };
  point('rollback-classified');
  let ok = true;
  j.changes.forEach((c, i) => {
    if (i === skip) return;
    const outcome = restoreOne(root, j, c, i, classes[i].class, restore, point);
    if (outcome === 'foreign-at-restore') {
      classes[i].class = outcome;
      ok = false;
    }
  });
  removeCreatedDirs(root, j);
  return { ok, classes };
}

function cleanup(root, j) {
  const tp = txnPaths(root, j.opId);
  if (j.stageDir && !j.stageDir.startsWith(tp.dir)) fs.rmSync(j.stageDir, { recursive: true, force: true });
  for (const d of [tp.stage, tp.backup, path.join(tp.dir, 'git-index')]) fs.rmSync(d, { recursive: true, force: true });
}

// ---------------------------------------------------------------- apply

/**
 * Apply a plan. Returns a result object; throws EngineError for input errors.
 * options: expectedDigest, strategy, lockWaitMs, staleMs, validate(plan, stageDir) -> diagnostics[],
 *          onTiming(name, ms)
 */
export function apply(root, plan, options = {}) {
  const { expectedDigest, strategy = 'aside', lockWaitMs = 2000, staleMs = 60_000, validate, onEvent, restore = 'aside' } = options;
  const point = (label) => {
    killPoint(label);
    onEvent?.(label);
  };
  if (!STRATEGIES.includes(strategy)) throw new EngineError('bad-strategy', EXIT.input, `unknown strategy ${strategy}`);
  checkPlan(root, plan, expectedDigest);
  const t = { start: performance.now() };
  const opId = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
  const j = {
    schemaVersion: 1,
    opId,
    planDigest: plan.planDigest,
    module: plan.module,
    strategy,
    pid: process.pid,
    state: null,
    history: [],
    changes: plan.changes.map((c) => ({ path: c.path, pre: c.preimageSha256, post: c.postimageSha256 })),
  };
  const result = (status, exit, extra = {}) => ({
    schemaVersion: 1,
    operationId: opId,
    status,
    exitCode: exit,
    planDigest: plan.planDigest,
    strategy,
    timings: Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'start').map(([k, v]) => [k, Math.round((v - t.start) * 1000) / 1000])),
    ...extra,
  });
  const abort = (reason, exit, extra = {}) => {
    cleanup(root, j);
    writeJournal(root, j, 'aborted', { reason, ...extra });
    return result('aborted', exit, { reason, ...extra });
  };

  // Re-running a plan that is already fully applied (e.g. after a crash at "committed") is a no-op.
  if (plan.changes.every((c) => hashFileOrNull(path.join(root, c.path)) === c.postimageSha256) && !checkInputs(root, plan).some((x) => x.kind === 'read-input-changed')) {
    return result('already-applied', EXIT.ok);
  }
  writeJournal(root, j, 'planned');
  point('planned');

  const early = checkInputs(root, plan);
  if (early.length) return abort('conflict', EXIT.conflict, { conflicts: early });

  const diagnostics = stage(root, plan, j, strategy, validate);
  t.staged = performance.now();
  point('staged');
  if (diagnostics.length) return abort('stage-validation-failed', EXIT.verify, { diagnostics });
  writeJournal(root, j, 'prepared');
  point('prepared');

  let lockInfo;
  try {
    lockInfo = acquireLock(root, opId, { waitMs: lockWaitMs, staleMs });
  } catch (e) {
    if (e instanceof EngineError && e.code === 'busy') return abort('busy', EXIT.conflict, { owner: e.details.owner });
    throw e;
  }
  t.locked = performance.now();
  point('locked');
  try {
    // A journal that reached "applying" or later belongs to an operation that held this lock; if we
    // now hold the lock, that operation crashed or stopped and the tree may be half-applied.
    const pending = pendingJournals(root, opId);
    if (pending.length) return abort('recovery-pending', EXIT.recovery, { pending: pending.map((o) => ({ opId: o.opId, state: o.state })) });
    const late = checkInputs(root, plan);
    if (late.length) return abort('conflict', EXIT.conflict, { conflicts: late, lock: lockInfo });
    // Writability probe (sandbox / permissions). Done under the lock because it creates and removes
    // the missing parent directories, which would race with another kata process otherwise.
    if (process.env.KATA_NO_PROBE !== '1') {
      const byDir = new Map(plan.changes.map((c) => [path.posix.dirname(c.path), c.path])); // one probe per directory
      const denied = [...byDir.values()].map((rel) => probeWritable(root, rel, opId)).filter(Boolean);
      if (denied.length) return abort('target-not-writable', EXIT.verify, { diagnostics: denied.map((d) => ({ code: 'target-not-writable', ...d })), lock: lockInfo });
    }
    t.probed = performance.now();

    j.createdDirs = [...new Set(plan.changes.flatMap((c) => missingDirs(root, c.path)))];
    writeJournal(root, j, 'applying');
    point('applying');
    try {
      if (strategy === 'git') {
        point('before-commit-git');
        commitGit(root, plan, j);
        point('applied-all');
      } else {
        plan.changes.forEach((c, i) => {
          point(`before-commit-${i}`);
          try {
            commitOne(root, j, c, i, strategy, point);
          } catch (e) {
            if (e instanceof CommitConflict) e.detail.index = i;
            throw e;
          }
          point(`applied-${i}`);
        });
      }
    } catch (e) {
      if (!(e instanceof CommitConflict)) {
        // I/O failure while replacing (e.g. EPERM from a sandbox): roll back what we did, if safe.
        const rb = rollback(root, j, { restore, point });
        const error = { code: e.code, syscall: e.syscall };
        if (!rb.ok) {
          writeJournal(root, j, 'recovery-required', { reason: 'commit-error', error, classes: rb.classes });
          return result('recovery-required', EXIT.recovery, { error, classes: rb.classes });
        }
        return abort('commit-error', EXIT.verify, { error, rolledBack: true, classes: rb.classes });
      }
      // The conflicting file itself was not replaced (rename/git: checked before writing; aside: the
      // moved-aside user file was linked back). If it could not be put back, keep everything.
      const skip = e.detail.restored === false ? -1 : e.detail.index;
      const rb = rollback(root, j, { skip, restore, point });
      if (!rb.ok) {
        writeJournal(root, j, 'recovery-required', { reason: 'conflict-during-commit', conflict: e.detail, classes: rb.classes });
        return result('recovery-required', EXIT.recovery, { conflict: e.detail, classes: rb.classes });
      }
      return abort('conflict', EXIT.conflict, { conflicts: [e.detail], rolledBack: true, lock: lockInfo });
    }
    t.applied = performance.now();

    writeJournal(root, j, 'verifying');
    point('verifying');
    const classes = j.changes.map((c, i) => ({ path: c.path, class: classify(root, j, c, i) }));
    if (classes.some((x) => x.class !== 'applied')) {
      writeJournal(root, j, 'recovery-required', { reason: 'verify-mismatch', classes });
      return result('recovery-required', EXIT.recovery, { classes });
    }
    fsyncDir(root);
    writeJournal(root, j, 'committed');
    point('committed');
    t.committed = performance.now();
  } finally {
    releaseLock(root, opId);
    t.unlocked = performance.now();
  }
  cleanup(root, j);
  t.cleaned = performance.now();
  return result('committed', EXIT.ok, {
    lock: { ...lockInfo, heldMs: Math.round((t.unlocked - t.locked) * 1000) / 1000 },
    changes: plan.changes.length,
  });
}

// ---------------------------------------------------------------- recovery

const journalAgeMs = (j) => Date.now() - Date.parse(j.history?.at(-1)?.at ?? 0);

/**
 * Recover every unfinished journal. Never touches a file whose content is neither ours nor the preimage.
 * The lock is taken first and the journals are read only while holding it: a journal read before the
 * lock can be stale (an apply that was in "applying" may have committed and cleaned up meanwhile).
 * A journal whose owner may still be running is left alone: planned/prepared ones belong to an apply
 * that has not taken the lock yet, and applying/verifying ones (seen under our lock) to an apply whose
 * lock was taken as stale. "May still be running" = the pid is alive or cannot be checked (EPERM from a
 * sandbox), and the journal was written within staleMs.
 */
export function recover(root, { staleMs = 60_000 } = {}) {
  const reports = [];
  const opId = `recover-${randomBytes(4).toString('hex')}`;
  let lockInfo;
  try {
    lockInfo = acquireLock(root, opId, { waitMs: 500, staleMs }); // also removes a lock left by a dead process
  } catch (e) {
    if (e instanceof EngineError) return { status: 'busy', exitCode: EXIT.conflict, owner: e.details.owner };
    throw e;
  }
  let exitCode = EXIT.ok;
  try {
    const all = readJournals(root); // under the lock
    const open = [];
    for (const j of all) {
      if (['committed', 'aborted'].includes(j.state)) continue;
      if (['planned', 'prepared', 'applying', 'verifying'].includes(j.state) && j.pid !== process.pid) {
        const owner = pidState(j.pid);
        if (owner !== 'dead' && journalAgeMs(j) <= staleMs) {
          reports.push({ opId: j.opId, was: j.state, action: 'none', status: 'owner-may-be-running', owner });
          if (!['planned', 'prepared'].includes(j.state)) exitCode = EXIT.conflict;
          continue;
        }
      }
      open.push(j);
    }
    // leftovers after a kill at "committed" (only finished journals: a live planned/prepared one owns its staging)
    for (const j of all) if (['committed', 'aborted'].includes(j.state)) cleanup(root, j);
    for (const j of open) {
      const was = j.state;
      if (j.state === 'unreadable') {
        reports.push({ opId: j.opId, was, action: 'none', status: 'recovery-required' });
        exitCode = EXIT.recovery;
        continue;
      }
      if (j.state === 'recovery-required') {
        const classes = j.changes.map((c, i) => ({ path: c.path, class: classify(root, j, c, i) }));
        reports.push({ opId: j.opId, was, action: 'none', status: 'recovery-required', classes });
        exitCode = EXIT.recovery;
        continue;
      }
      if (j.state === 'verifying') {
        const classes = j.changes.map((c, i) => ({ path: c.path, class: classify(root, j, c, i) }));
        if (classes.every((x) => x.class === 'applied')) {
          writeJournal(root, j, 'committed', { recoveredFrom: was });
          cleanup(root, j);
          reports.push({ opId: j.opId, was, action: 'roll-forward', status: 'committed' });
          continue;
        }
      }
      // planned / prepared / applying / verifying-with-mismatch: roll back if safe
      const rb = rollback(root, j);
      if (rb.ok) {
        cleanup(root, j);
        writeJournal(root, j, 'aborted', { reason: 'recovered-rollback', recoveredFrom: was });
        reports.push({ opId: j.opId, was, action: 'rollback', status: 'aborted', classes: rb.classes });
      } else {
        writeJournal(root, j, 'recovery-required', { reason: 'foreign-edit-during-recovery', recoveredFrom: was, classes: rb.classes });
        reports.push({ opId: j.opId, was, action: 'none', status: 'recovery-required', classes: rb.classes });
        exitCode = EXIT.recovery;
      }
    }
  } finally {
    releaseLock(root, opId);
  }
  const status = exitCode === EXIT.recovery ? 'recovery-required' : exitCode === EXIT.conflict ? 'busy' : reports.some((r) => r.action !== 'none') ? 'recovered' : 'clean';
  return { status, exitCode, lock: lockInfo, reports };
}
