// Usage: node run-all.mjs [runs=10] [label]
// For every input x engine: `runs` fresh processes (file visit order alternates sorted / reverse / shuffle),
// records output hashes (determinism), timings and memory. Writes results/<label>.json.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { arch, cpus, loadavg, platform, release } from 'node:os';
import { join } from 'node:path';

const runs = Number(process.argv[2] ?? 10);
const label = process.argv[3] ?? `${platform()}-${arch()}`;
const ENGINES = ['oxc', 'ts6', 'ts7-70', 'ts7-71'];
const INPUTS = ['fixture', '.gen/large-10', '.gen/large-50'];
for (const [dir, n] of [['.gen/large-10', 10], ['.gen/large-50', 50]]) if (!existsSync(dir)) execFileSync(process.execPath, ['gen-large.mjs', String(n), dir]);

const tmp = 'out/run-all';
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
mkdirSync('results', { recursive: true });

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const CATS = ['edges', 'symbols', 'trpcCalls', 'tables', 'unions', 'signatures', 'routes', 'mounts', 'portsAdapters', 'unresolved', 'diagnostics'];

const results = {
  label,
  env: {
    platform: platform(),
    arch: arch(),
    osRelease: release(),
    cpus: cpus().length,
    // 1/5/15-minute load average at start and end: other processes on the machine affect the timings
    loadavgStart: loadavg().map((x) => +x.toFixed(2)),
    node: process.version,
    versions: Object.fromEntries(['typescript', '@typescript/native', '@typescript/native71', 'oxc-parser', 'oxc-resolver', '@trpc/server', 'hono', 'drizzle-orm', 'zod', 'react', '@types/react', 'vite'].map((p) => [p, JSON.parse(readFileSync(join('node_modules', p, 'package.json'), 'utf8')).version])),
  },
  runs,
  cases: [],
};
for (const input of INPUTS) {
  const expected = existsSync(join(input, 'expected-counts.json')) ? JSON.parse(readFileSync(join(input, 'expected-counts.json'), 'utf8')) : null;
  for (const engine of ENGINES) {
    const metas = [];
    let counts = null;
    for (let i = 0; i < runs; i++) {
      const order = i % 3 === 0 ? 'sorted' : i % 3 === 1 ? 'reverse' : `shuffle:${i}`;
      const o = join(tmp, `${engine}-${input.replace(/\W+/g, '_')}-${i}.json`);
      const m = join(tmp, `meta-${i}.json`);
      execFileSync(process.execPath, ['extract.mjs', engine, input, '--order', order, '--out', o, '--meta', m], { stdio: ['ignore', 'ignore', 'inherit'] });
      metas.push(JSON.parse(readFileSync(m, 'utf8')));
      if (i === 0) {
        const r = JSON.parse(readFileSync(o, 'utf8'));
        counts = Object.fromEntries(CATS.map((c) => [c, r[c].length]));
        counts.trpcResolved = r.trpcCalls.filter((x) => x.procedure).length;
        counts.tablesWithColumns = r.tables.filter((x) => x.columns).length;
        counts.symbolsResolved = r.symbols.filter((x) => x.definedIn).length;
        counts.edgesResolved = r.edges.filter((x) => x.to).length;
      }
    }
    const hashes = [...new Set(metas.map((x) => x.sha256))];
    const tot = metas.map((x) => x.ms.total);
    const c = {
      input,
      engine,
      version: metas[0].version,
      files: metas[0].files,
      identicalOutputs: hashes.length === 1,
      sha256: hashes,
      ms: { p50: pct(tot, 50), p95: pct(tot, 95), max: Math.max(...tot), setupP50: pct(metas.map((x) => x.ms.setup), 50), extractP50: pct(metas.map((x) => x.ms.extract), 50) },
      rssMiB: {
        nodeMax: +(Math.max(...metas.map((x) => x.rssKiB?.self ?? 0)) / 1024).toFixed(0),
        childrenMax: +(Math.max(...metas.map((x) => x.rssKiB?.children ?? 0)) / 1024).toFixed(0),
      },
      counts,
      expectedCounts: expected,
    };
    results.cases.push(c);
    console.log(JSON.stringify({ input: c.input, engine: c.engine, identical: c.identicalOutputs, ms: c.ms, rssMiB: c.rssMiB }));
  }
}
results.env.loadavgEnd = loadavg().map((x) => +x.toFixed(2));
writeFileSync(join('results', `${label}.json`), JSON.stringify(results, null, 1) + '\n');
