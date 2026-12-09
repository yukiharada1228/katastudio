// Helpers to drive Wrangler local D1 (Miniflare/workerd) from Node, one isolated database per scenario.
// Local only: every call uses `--local --persist-to <scenario>/state`. No Cloudflare login, no remote D1.
// External traffic is disabled with the three variables decided in ADR-016 / E26-03 (K7).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPIKE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const WORK_DIR = join(SPIKE_DIR, '.work');
const WRANGLER = join(SPIKE_DIR, 'node_modules', '.bin', 'wrangler');

const ENV = {
  ...process.env,
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
  CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  CI: '1',
  NO_COLOR: '1',
  FORCE_COLOR: '0',
};

const WRANGLER_JSONC = `{
  // Local-only spike config. database_id is a placeholder; nothing here talks to Cloudflare.
  "name": "e26-04-spike",
  "compatibility_date": "2026-11-01",
  "send_metrics": false,
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "spike",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "migrations",
      "migrations_pattern": "migrations/*/migration.sql"
    }
  ]
}
`;

/** Creates a fresh scenario folder (wrangler.jsonc, empty migrations/, empty state/). */
export function createScenario(name) {
  const dir = join(WORK_DIR, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'migrations'), { recursive: true });
  writeFileSync(join(dir, 'wrangler.jsonc'), WRANGLER_JSONC);
  let seq = 0;
  return {
    name,
    dir,
    /** Adds migrations/<NNNN>_<label>/migration.sql (Drizzle 1.0 folder layout, unique numeric prefix). */
    addMigration(label, sql) {
      seq += 1;
      const folder = join(dir, 'migrations', `${String(seq).padStart(4, '0')}_${label}`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'migration.sql'), sql);
      return folder;
    },
    async apply() {
      return wrangler(dir, ['d1', 'migrations', 'apply', 'spike', '--local', '--persist-to', './state']);
    },
    /** Runs SQL with `wrangler d1 execute --json --file`; returns one result array per statement. */
    async query(sql) {
      const file = join(dir, `.q-${Date.now()}-${Math.random().toString(16).slice(2)}.sql`);
      writeFileSync(file, sql);
      const r = await wrangler(dir, ['d1', 'execute', 'spike', '--local', '--persist-to', './state', '--json', '--file', file]);
      rmSync(file, { force: true });
      if (r.code !== 0) return { ok: false, error: lastError(r.out), raw: r.out };
      const json = JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
      return { ok: true, results: json.map((x) => x.results ?? []) };
    },
  };
}

function wrangler(cwd, args) {
  return new Promise((resolve) => {
    const p = spawn(WRANGLER, args, { cwd, env: { ...ENV, WRANGLER_LOG_PATH: join(cwd, 'logs') } });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => p.kill('SIGKILL'), 180_000);
    p.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, out: scrub(stripAnsi(stdout + stderr)) });
    });
  });
}

const stripAnsi = (t) => t.replace(/\u001b\[[0-9;]*m/g, '');

/** Replaces absolute local paths in logs (privacy: no user names / home paths in committed results). */
export function scrub(text) {
  return text.split(SPIKE_DIR).join('<spike>').replace(/\/Users\/[^/\s]+/g, '~').replace(/\/home\/[^/\s]+/g, '~');
}

export function lastError(out) {
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  const err = lines.filter((l) => /ERROR|Error|error:|failed/.test(l));
  return (err.length ? err : lines.slice(-3)).join(' | ');
}
