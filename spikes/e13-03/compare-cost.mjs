// Usage: node compare-cost.mjs <baselineSpikeDir> [runs=10] [engine=ts6] [label]
// Measures the cost of the .tsx/React/vite-client inputs added after review by running the baseline spike (commit
// 03c809a: .ts only, no React, no vite types) and this spike alternately on the same machine, so that both see the
// same background load. Prepare the baseline with:
//   git archive 03c809a spikes/e13-03 | tar -x -C <dir> && ln -s "$PWD/node_modules" <dir>/spikes/e13-03/node_modules
// Writes results/compare-cost-<label>.json.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, loadavg, platform } from 'node:os';
import { join, resolve } from 'node:path';

const base = resolve(process.argv[2]);
const runs = Number(process.argv[3] ?? 10);
const engine = process.argv[4] ?? 'ts6';
const label = process.argv[5] ?? `${platform()}-${arch()}`;
const SIDES = { baseline: base, current: resolve('.') };
const INPUTS = [
  ['fixture', null],
  ['.gen/large-10', 10],
];
for (const dir of Object.values(SIDES)) for (const [inp, n] of INPUTS) if (n && !existsSync(join(dir, inp))) execFileSync(process.execPath, ['gen-large.mjs', String(n), inp], { cwd: dir });

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
mkdirSync('out', { recursive: true });
const loadStart = loadavg().map((x) => +x.toFixed(2));
const cases = [];
for (const [inp] of INPUTS) {
  const t = { baseline: [], current: [] };
  const files = {};
  for (let i = 0; i < runs; i++) {
    for (const [side, dir] of i % 2 ? Object.entries(SIDES).reverse() : Object.entries(SIDES)) {
      const m = resolve('out', `cmp-meta-${side}.json`);
      execFileSync(process.execPath, ['extract.mjs', engine, inp, '--out', resolve('out', `cmp-${side}.json`), '--meta', m], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
      const meta = JSON.parse(readFileSync(m, 'utf8'));
      t[side].push(meta);
      files[side] = meta.files;
    }
  }
  const sum = (xs) => ({
    p50: pct(xs.map((x) => x.ms.total), 50),
    p95: pct(xs.map((x) => x.ms.total), 95),
    setupP50: pct(xs.map((x) => x.ms.setup), 50),
    extractP50: pct(xs.map((x) => x.ms.extract), 50),
    rssMiBMax: Math.round(Math.max(...xs.map((x) => x.rssKiB?.self ?? 0)) / 1024),
  });
  const c = { input: inp, engine, runs, files, baseline: sum(t.baseline), current: sum(t.current) };
  cases.push(c);
  console.log(JSON.stringify(c));
}
writeFileSync(join('results', `compare-cost-${label}.json`), JSON.stringify({ label, node: process.version, loadavgStart: loadStart, loadavgEnd: loadavg().map((x) => +x.toFixed(2)), cases }, null, 1) + '\n');
