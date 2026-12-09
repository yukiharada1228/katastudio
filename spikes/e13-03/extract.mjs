// Usage: node extract.mjs <oxc|ts6|ts7-70|ts7-71> <projectRoot> [--out result.json] [--meta meta.json]
// Prints the normalized extraction result (deterministic JSON). Timings and memory go to --meta (never into the result).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ensurePoisonTypescript, ensureWorkspaceLink, listSourceFiles, normalize } from './lib/common.mjs';

const [engineName, rootArg, ...rest] = process.argv.slice(2);
const opt = (k) => {
  const i = rest.indexOf(k);
  return i >= 0 ? rest[i + 1] : undefined;
};
const root = resolve(rootArg ?? 'fixture');
ensureWorkspaceLink(root);
ensurePoisonTypescript(root);
// --order sorted|reverse|shuffle:<seed> varies the order in which files are visited (the output must not change)
const order = opt('--order') ?? 'sorted';
const files = listSourceFiles(root);
if (order === 'reverse') files.reverse();
else if (order.startsWith('shuffle:')) {
  let seed = Number(order.slice(8)) >>> 0 || 1;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = files.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [files[i], files[j]] = [files[j], files[i]];
  }
}

/** RSS (KiB) of this process and all of its descendants (the TS7 Go server is a child process). */
function treeRssKiB() {
  try {
    const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,comm='], { encoding: 'utf8' })
      .trim()
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .filter((c) => !/(^|\/)ps$/.test(c.slice(3).join(' '))) // the ps process itself
      .map((c) => c.slice(0, 3).map(Number));
    const kids = new Map();
    for (const [pid, ppid] of rows) kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
    const rss = new Map(rows.map(([pid, , kb]) => [pid, kb]));
    let self = 0;
    let children = 0;
    const stack = [process.pid];
    while (stack.length) {
      const p = stack.pop();
      if (p === process.pid) self = rss.get(p) ?? 0;
      else children += rss.get(p) ?? 0;
      stack.push(...(kids.get(p) ?? []));
    }
    return { self, children };
  } catch {
    return null;
  }
}

const t0 = performance.now();
let engine;
let version;
let raw;
let tSetup;
if (engineName === 'oxc') {
  const { extractOxc, oxcVersions } = await import('./lib/engine-oxc.mjs');
  version = oxcVersions();
  tSetup = performance.now();
  raw = extractOxc(root, files);
} else {
  const { extractTs } = await import('./lib/ts-extract.mjs');
  if (engineName === 'ts6') {
    const { createTs6Engine } = await import('./lib/engine-ts6.mjs');
    engine = createTs6Engine(root);
  } else if (engineName === 'ts7-70' || engineName === 'ts7-71') {
    const { createTs7Engine } = await import('./lib/engine-ts7.mjs');
    engine = await createTs7Engine(root, engineName.slice(4));
  } else {
    console.error(`unknown engine ${engineName}`);
    process.exit(2);
  }
  version = engine.version;
  tSetup = performance.now();
  raw = extractTs(engine, root, files);
}
const tExtract = performance.now();
const mem = treeRssKiB();
const heap = process.memoryUsage();
engine?.close();
const result = normalize(raw);
const json = JSON.stringify(result, null, 1) + '\n';
const meta = {
  engine: engineName,
  version,
  order,
  files: files.length,
  ms: { setup: +(tSetup - t0).toFixed(1), extract: +(tExtract - tSetup).toFixed(1), total: +(tExtract - t0).toFixed(1) },
  rssKiB: mem,
  heapUsedMiB: +(heap.heapUsed / 1048576).toFixed(1),
  sha256: createHash('sha256').update(json).digest('hex'),
};
if (opt('--out')) writeFileSync(opt('--out'), json);
else process.stdout.write(json);
if (opt('--meta')) writeFileSync(opt('--meta'), JSON.stringify(meta) + '\n');
else console.error(JSON.stringify(meta));
