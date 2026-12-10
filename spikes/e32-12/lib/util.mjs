// Small helpers shared by the E32-12 spike engine. Throwaway spike code, not product code.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Canonical JSON: object keys sorted recursively, no whitespace. Used for planDigest. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** sha256 of a file, or null when it does not exist. Throws on other errors. */
export function hashFileOrNull(p) {
  try {
    return sha256(fs.readFileSync(p));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/** Durable small-file write: temp file in the same directory, fsync, rename, fsync the directory. */
export function writeFileDurable(p, data) {
  const dir = path.dirname(p);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(p)}.${process.pid}.tmp`);
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, p);
  fsyncDir(dir);
}

export function fsyncDir(dir) {
  const fd = fs.openSync(dir, 'r');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** Kill point used by the crash tests: KILL_AT=<label> makes the process SIGKILL itself at that label. */
export function killPoint(label) {
  if (process.env.KILL_AT && process.env.KILL_AT === label) process.kill(process.pid, 'SIGKILL');
}

/** Exit codes from design doc §22.2 (initial proposal). */
export const EXIT = { ok: 0, input: 2, conflict: 3, verify: 4, recovery: 5 };

export class EngineError extends Error {
  constructor(code, exit, message, details = {}) {
    super(message);
    this.code = code;
    this.exit = exit;
    this.details = details;
  }
}

/** Walk a directory and return sorted relative file paths (regular files and symlinks). */
export function walk(root, { exclude = () => false } = {}) {
  const out = [];
  const rec = (rel) => {
    const abs = path.join(root, rel);
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (exclude(r)) continue;
      if (ent.isDirectory()) rec(r);
      else out.push(r);
    }
  };
  rec('');
  return out.sort();
}

/**
 * Fingerprint of a directory tree: every entry's path, type, mode, size, mtime and content hash.
 * Used for "no change" checks (AT01) and for comparing pre/post states in the crash tests.
 */
export function treeFingerprint(root, { exclude = () => false, withMtime = true } = {}) {
  const entries = [];
  const rec = (rel) => {
    const abs = rel ? path.join(root, rel) : root;
    const st = fs.lstatSync(abs);
    const e = { p: rel || '.', mode: st.mode, type: st.isDirectory() ? 'd' : st.isSymbolicLink() ? 'l' : 'f' };
    if (withMtime && e.type !== 'd') e.mtimeNs = String(fs.lstatSync(abs, { bigint: true }).mtimeNs);
    if (e.type === 'f') {
      e.size = st.size;
      e.sha256 = sha256(fs.readFileSync(abs));
    } else if (e.type === 'l') e.link = fs.readlinkSync(abs);
    entries.push(e);
    if (e.type === 'd') {
      for (const name of fs.readdirSync(abs).sort()) {
        const r = rel ? `${rel}/${name}` : name;
        if (!exclude(r)) rec(r);
      }
    }
  };
  rec('');
  return { digest: sha256(canonical(entries)), count: entries.length };
}

/** Content-only state of the files a plan touches: path -> sha256|null. */
export function contentState(root, paths) {
  return Object.fromEntries(paths.map((p) => [p, hashFileOrNull(path.join(root, p))]));
}
