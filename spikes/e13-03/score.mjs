// Usage: node score.mjs expected.json out/oxc.json out/ts6.json ...
// Per category: matched / expected, entries that the engine reported as unknown (null + an `unresolved` record),
// entries silently missing, and extra entries. Prints a JSON report.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const [expPath, ...outs] = process.argv.slice(2);
const exp = JSON.parse(readFileSync(expPath, 'utf8'));
const CATS = ['edges', 'symbols', 'trpcCalls', 'tables', 'unions', 'signatures', 'routes', 'mounts', 'portsAdapters'];
// identity of an entry (what it is about), independent of the resolved value
const ID = {
  edges: (x) => [x.from, x.specifier, x.kind, x.typeOnly],
  symbols: (x) => [x.file, x.name],
  trpcCalls: (x) => [x.file, x.path, x.op],
  tables: (x) => [x.file, x.name],
  unions: (x) => [x.file, x.name],
  signatures: (x) => [x.file, x.name],
  routes: (x) => [x.file, x.receiver, x.method, x.path],
  mounts: (x) => [x.file, x.receiver, x.prefix],
  portsAdapters: (x) => [x.adapter],
};
const k = (o) => JSON.stringify(o);

const report = {};
for (const p of outs) {
  const got = JSON.parse(readFileSync(p, 'utf8'));
  const r = {};
  for (const c of CATS) {
    const e = new Map(exp[c].map((x) => [k(ID[c](x)), x]));
    const g = new Map(got[c].map((x) => [k(ID[c](x)), x]));
    let matched = 0;
    const wrong = [];
    const unknown = [];
    const missing = [];
    for (const [id, x] of e) {
      const y = g.get(id);
      if (!y) (got.unresolved.some((u) => u.file === x.file && u.name === x.name) ? unknown : missing).push(id);
      else if (k(x) === k(y)) matched++;
      else if (Object.values(y).includes(null) && !Object.values(x).includes(null)) unknown.push(id);
      else wrong.push({ expected: x, got: y });
    }
    const extra = [...g.keys()].filter((id) => !e.has(id));
    r[c] = { expected: e.size, matched, unknown, missing, wrong, extra };
  }
  const total = CATS.reduce((a, c) => a + r[c].expected, 0);
  const matched = CATS.reduce((a, c) => a + r[c].matched, 0);
  r._summary = {
    matched,
    total,
    rate: +(matched / total).toFixed(3),
    unknownReported: CATS.reduce((a, c) => a + r[c].unknown.length, 0),
    silentlyMissing: CATS.reduce((a, c) => a + r[c].missing.length, 0),
    wrong: CATS.reduce((a, c) => a + r[c].wrong.length, 0),
    extra: CATS.reduce((a, c) => a + r[c].extra.length, 0),
    unresolvedRecords: got.unresolved.length,
    diagnosticCodes: got.diagnostics.map((d) => d.code),
  };
  report[basename(p, '.json')] = r;
}
console.log(JSON.stringify(report, null, 1));
