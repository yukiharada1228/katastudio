// Plan layer: a pure, in-memory virtual tree. Generators read the project through it and record
// writes/deletes; nothing touches the disk. The plan carries every target's preimage hash, every
// read input's hash, and the full postimage, and is bound by planDigest. Dry-run prints this object;
// apply consumes this same object (see apply.mjs) and never re-runs the generator.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256, canonical, EngineError, EXIT } from './util.mjs';

export const PLAN_SCHEMA = 1;
export const ENGINE_VERSION = 'e32-12-spike/1';

// Paths that a sandboxed Claude Code session may not write even inside the working directory
// (code.claude.com/docs/en/sandboxing "Protected paths", retrieved 2026-12-10). The engine reports
// them in the plan so the caller knows before applying.
// All comparisons below run on a case-folded path: the default macOS volume (APFS) and Windows are
// case-insensitive, so `.CLAUDE/skills` and `.DEV.VARS` name the same files as the lower-case forms.
const SANDBOX_PROTECTED = [
  /^\.claude\/(settings\.json|settings\.local\.json)$/,
  /^\.claude\/(skills|agents|commands|hooks|workflows)(\/|$)/,
  /^\.claude\/scheduled_tasks\.json$/,
  /^\.mcp\.json$/,
  /^\.(bashrc|bash_profile|zshrc|zprofile|profile|gitconfig|gitmodules|ripgreprc)$/,
  /^\.(vscode|idea)(\/|$)/,
  /^(head|objects|refs|config|hooks)(\/|$)/,
];

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const SECRET_FILE = /^(\.env(\..*)?|\.dev\.vars(\..*)?)$/;
/** Case- and Unicode-normalisation-insensitive key for one path or segment. */
export const foldPath = (s) => s.normalize('NFC').toLowerCase();

/** Validate a project-relative target path syntactically and against the filesystem (symlinks). */
export function validateTarget(root, rel) {
  const bad = (reason) => {
    throw new EngineError('invalid-path', EXIT.input, `invalid target path: ${reason}`, { path: rel, reason });
  };
  if (typeof rel !== 'string' || rel.length === 0) bad('empty');
  if (rel.length > 1024) bad('too-long');
  if (rel.includes('\0')) bad('nul');
  if (rel.includes('\\')) bad('backslash');
  if (path.posix.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) bad('absolute');
  if (rel.normalize('NFC') !== rel) bad('not-nfc');
  const segs = rel.split('/');
  for (const s of segs) {
    if (s === '' || s === '.' || s === '..') bad('traversal-or-empty-segment');
    if (WINDOWS_RESERVED.test(s)) bad('reserved-name');
    if (/[. ]$/.test(s)) bad('trailing-dot-or-space');
  }
  const folded = segs.map(foldPath);
  if (folded[0] === '.git') bad('git-dir');
  // Only the exact `.studio/modules.lock.json` is a project file; `.STUDIO/txn/x` is the engine's state.
  if (folded[0] === '.studio' && !(rel === '.studio/modules.lock.json')) bad('engine-state-dir');
  if (SECRET_FILE.test(folded[folded.length - 1])) bad('secret-file');
  // Every existing ancestor must be a real directory; the target, if it exists, a regular file. Each
  // segment must also match the on-disk name exactly: on a case- or normalisation-insensitive volume
  // `SRC/x.ts` would otherwise resolve to `src/x.ts`, and on a case-sensitive one it would create a
  // sibling that collides when the project is cloned to macOS or Windows.
  let cur = root;
  for (let i = 0; i < segs.length; i++) {
    let names;
    try {
      names = fs.readdirSync(cur);
    } catch (e) {
      if (e.code === 'ENOENT') break;
      throw e;
    }
    if (!names.includes(segs[i]) && names.some((n) => foldPath(n) === folded[i])) bad('case-collision-on-disk');
    cur = path.join(cur, segs[i]);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch (e) {
      if (e.code === 'ENOENT') break;
      throw e;
    }
    if (st.isSymbolicLink()) bad('symlink');
    if (i < segs.length - 1 && !st.isDirectory()) bad('ancestor-not-directory');
    if (i === segs.length - 1 && !st.isFile()) bad('not-regular-file');
  }
}

export const isSandboxProtected = (rel) => SANDBOX_PROTECTED.some((re) => re.test(foldPath(rel)));

/** Virtual tree over a project root. Records reads (with hashes) and writes; never writes to disk. */
export class VirtualTree {
  constructor(root) {
    this.root = root;
    this.changes = new Map(); // rel -> { content: Buffer|null }
    this.reads = new Map(); // rel -> sha256|null as observed on disk
  }
  #disk(rel) {
    validateTarget(this.root, rel);
    const abs = path.join(this.root, rel);
    let buf = null;
    try {
      buf = fs.readFileSync(abs);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (!this.reads.has(rel)) this.reads.set(rel, buf ? sha256(buf) : null);
    return buf;
  }
  read(rel) {
    if (this.changes.has(rel)) return this.changes.get(rel).content;
    return this.#disk(rel);
  }
  readText(rel) {
    const b = this.read(rel);
    return b === null ? null : b.toString('utf8');
  }
  exists(rel) {
    return this.read(rel) !== null;
  }
  write(rel, content) {
    validateTarget(this.root, rel);
    this.#disk(rel); // record the preimage
    this.changes.set(rel, { content: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8') });
  }
  delete(rel) {
    validateTarget(this.root, rel);
    this.#disk(rel);
    this.changes.set(rel, { content: null });
  }
}

function gitHead(root) {
  try {
    return execFileSync('git', ['-C', root, 'rev-parse', '--verify', '-q', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    }).trim();
  } catch {
    return null;
  }
}

export function digestOf(plan) {
  const { planDigest: _ignored, ...rest } = plan;
  return sha256(canonical(rest));
}

/**
 * Build a plan by running `generator(tree, inputs)` against a virtual tree. Pure with respect to the
 * project: only reads. `gitHead` reads .git with GIT_OPTIONAL_LOCKS=0 so that it does not refresh the index.
 */
export function createPlan(root, module, inputs, generator) {
  const tree = new VirtualTree(root);
  try {
    generator(tree, inputs, module);
  } catch (e) {
    if (e instanceof EngineError) throw e;
    // e.g. an integration point is missing or a read input is absent: incompatible project state.
    throw new EngineError('generator-failed', EXIT.input, 'module generator could not plan against this project', { cause: e.code ?? e.name });
  }
  const changes = [];
  const lower = new Map();
  for (const [rel, { content }] of [...tree.changes].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const pre = tree.reads.get(rel) ?? null;
    const post = content === null ? null : sha256(content);
    if (pre === post) continue; // no-op write
    const key = foldPath(rel);
    if (lower.has(key)) {
      throw new EngineError('invalid-path', EXIT.input, 'case-insensitive path collision', { path: rel, other: lower.get(key) });
    }
    lower.set(key, rel);
    changes.push({
      path: rel,
      op: pre === null ? 'create' : post === null ? 'delete' : 'update',
      preimageSha256: pre,
      postimageSha256: post,
      contentBase64: content === null ? null : content.toString('base64'),
      sandboxProtected: isSandboxProtected(rel),
    });
  }
  const reads = [...tree.reads]
    .filter(([rel]) => !tree.changes.has(rel))
    .map(([rel, h]) => ({ path: rel, sha256: h }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  const plan = {
    schemaVersion: PLAN_SCHEMA,
    kind: 'kata.plan',
    engine: ENGINE_VERSION,
    module: { name: module.name, version: module.version, manifestSha256: module.manifestSha256 },
    inputs,
    baseRevision: gitHead(root),
    reads,
    changes,
  };
  plan.planDigest = digestOf(plan);
  return plan;
}

/** The dry-run view. It is derived from the plan object only (no second implementation of the transforms). */
export function dryRunView(plan) {
  return {
    schemaVersion: 1,
    status: 'planned',
    planDigest: plan.planDigest,
    baseRevision: plan.baseRevision,
    module: plan.module,
    changes: plan.changes.map((c) => ({
      path: c.path,
      op: c.op,
      preimageSha256: c.preimageSha256,
      postimageSha256: c.postimageSha256,
      sandboxProtected: c.sandboxProtected,
    })),
    reads: plan.reads,
    diagnostics: plan.changes
      .filter((c) => c.sandboxProtected)
      .map((c) => ({ code: 'sandbox-protected-path', path: c.path, severity: 'warning' })),
  };
}

/** Re-check a plan received from outside (e.g. a plan file): digest, then every path again. */
export function checkPlan(root, plan, expectedDigest) {
  if (plan?.schemaVersion !== PLAN_SCHEMA || plan?.kind !== 'kata.plan') {
    throw new EngineError('plan-schema', EXIT.input, 'unsupported plan');
  }
  const actual = digestOf(plan);
  if (actual !== plan.planDigest || (expectedDigest && expectedDigest !== actual)) {
    throw new EngineError('plan-digest-mismatch', EXIT.input, 'plan digest does not match', { expected: expectedDigest ?? plan.planDigest, actual });
  }
  for (const c of plan.changes) {
    validateTarget(root, c.path);
    const content = c.contentBase64 === null ? null : Buffer.from(c.contentBase64, 'base64');
    if ((content === null ? null : sha256(content)) !== c.postimageSha256) {
      throw new EngineError('plan-content-mismatch', EXIT.input, 'postimage hash mismatch', { path: c.path });
    }
  }
}
