// E39-06 failure case: install with peer-mismatched versions. Uses `npm install --dry-run --ignore-scripts`
// in throwaway folders under work/peer (resolution only; nothing is installed). Writes results/peer.json.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname);
const CASES = [
  { name: 'baseline-0.7.20', deps: { '@astryxdesign/core': '0.7.20', '@astryxdesign/theme-neutral': '0.7.20', '@stylexjs/stylex': '0.19.2', react: '19.3.1', 'react-dom': '19.3.1' } },
  { name: 'theme-core-mismatch', deps: { '@astryxdesign/core': '0.7.19', '@astryxdesign/theme-neutral': '0.7.20', '@stylexjs/stylex': '0.19.2', react: '19.3.1', 'react-dom': '19.3.1' } },
  { name: 'react-18', deps: { '@astryxdesign/core': '0.7.20', '@astryxdesign/theme-neutral': '0.7.20', '@stylexjs/stylex': '0.19.2', react: '18.3.1', 'react-dom': '18.3.1' } },
  { name: 'stylex-0.18', deps: { '@astryxdesign/core': '0.7.20', '@astryxdesign/theme-neutral': '0.7.20', '@stylexjs/stylex': '0.18.3', react: '19.3.1', 'react-dom': '19.3.1' } },
];
const out = [];
for (const c of CASES) {
  const dir = join(ROOT, 'work', 'peer', c.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `e39-06-peer-${c.name}`, private: true, dependencies: c.deps }, null, 1));
  const r = spawnSync('npm', ['install', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8', timeout: 180000 });
  const lines = (r.stdout + r.stderr).split('\n').map((l) => l.split(dir).join('<case>').replace(/\/Users\/[^/\s]+/g, '~')).filter((l) => /ERESOLVE|peer|Could not resolve|Conflicting|While resolving|Found:|code E|added/.test(l));
  out.push({ name: c.name, deps: c.deps, exit: r.status, lines: lines.slice(0, 12) });
}
writeFileSync(join(ROOT, 'results', 'peer.json'), JSON.stringify(out, null, 1) + '\n');
for (const o of out) console.log(o.name, o.exit, o.lines.slice(0, 4).join(' | '));
