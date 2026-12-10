// Harness helpers for phases.mjs: work directories, child CLI runs (optionally under Seatbelt), the
// separate writer process, and redaction of local paths in results.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

export const SPIKE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workRoot = process.env.WORK || path.join(os.tmpdir(), 'e3212-work');
fs.mkdirSync(workRoot, { recursive: true });
export const WORK = fs.realpathSync(workRoot);
export const TMP = fs.realpathSync(os.tmpdir());
export const CLI = path.join(SPIKE, 'cli.mjs');

let seq = 0;
export function workDir(name) {
  const d = path.join(WORK, `${name}-${process.pid}-${seq++}`);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function sandboxArgs(profile, root) {
  if (!profile) return [];
  return ['sandbox-exec', '-f', path.join(SPIKE, 'sandbox', `${profile}.sb`), '-D', `PROJECT=${root}`, '-D', `TMPDIR=${TMP}`];
}

/** Run the CLI as a child. Returns { code, signal, json, stderr }. */
export function runCli(args, { root, env = {}, sandbox = null } = {}) {
  const pre = sandboxArgs(sandbox, root);
  const cmd = [...pre, process.execPath, CLI, ...args];
  const r = spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8', env: { ...process.env, ...env } });
  let json = null;
  try {
    json = JSON.parse(r.stdout.trim().split('\n').pop());
  } catch {
    /* killed or no output */
  }
  return { code: r.status, signal: r.signal, json, stderr: r.stderr.trim().slice(0, 500) };
}

/** Start two CLI children at (nearly) the same instant; resolve with both results. */
export function runCliPair(argsA, argsB) {
  const one = (args) =>
    new Promise((resolve) => {
      const c = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      c.stdout.on('data', (d) => (out += d));
      c.on('close', (code) => {
        let json = null;
        try {
          json = JSON.parse(out.trim());
        } catch {
          /* ignore */
        }
        resolve({ code, json });
      });
    });
  return Promise.all([one(argsA), one(argsB)]);
}

/** The separate "IDE" writer process. */
export class Writer {
  constructor() {
    this.proc = spawn(process.execPath, [path.join(SPIKE, 'writer.mjs')], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.queue = [];
    this.waiters = [];
    readline.createInterface({ input: this.proc.stdout }).on('line', (l) => {
      const m = JSON.parse(l);
      if (this.waiters.length) this.waiters.shift()(m);
      else this.queue.push(m);
    });
  }
  next() {
    return this.queue.length ? Promise.resolve(this.queue.shift()) : new Promise((r) => this.waiters.push(r));
  }
  send(cmd) {
    this.proc.stdin.write(`${JSON.stringify(cmd)}\n`);
  }
  async save(p, content, { mode = 'inplace', delayUs = 0 } = {}) {
    this.send({ path: p, content, mode, delayUs });
    return this.next();
  }
  close() {
    this.proc.stdin.end();
  }
}

export function redact(value) {
  const reps = [
    [WORK, '<work>'],
    [TMP, '<tmpdir>'],
    [os.homedir(), '~'],
  ];
  let s = JSON.stringify(value, null, 2);
  for (const [a, b] of reps) s = s.split(a).join(b);
  return s;
}

export function saveResult(name, value) {
  const p = path.join(SPIKE, 'results', `${name}.json`);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${redact(value)}\n`);
  return p;
}

export function env() {
  const git = spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout.trim();
  const sw = spawnSync('sw_vers', [], { encoding: 'utf8' }).stdout.trim().replace(/\s+/g, ' ');
  return { node: process.version, git, os: sw, arch: process.arch, cpus: os.cpus().length, at: new Date().toISOString() };
}
