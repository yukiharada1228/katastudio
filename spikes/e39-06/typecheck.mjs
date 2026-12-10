// E39-06: type checks with TS 7.0.2 (`tsc`, @typescript/native alias) and TS 6.0.2 (`tsc6`), recording the
// diagnostics (code and file:line:col), not just the exit code. Writes results/typecheck.json.
//   tsconfig.json            everything (app, stories, .storybook, vite.config.ts), skipLibCheck true
//   tsconfig.json + --skipLibCheck false
//   tsconfig.app.json        the app only (src without stories), skipLibCheck false
//   tsconfig.node.json       vite.config.ts only, skipLibCheck false
//   tsconfig.storybook.json  .storybook and stories only, skipLibCheck true
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname);
const COMPILERS = {
  ts7: [join(ROOT, 'node_modules/@typescript/native/bin/tsc')],
  ts6: [join(ROOT, 'node_modules/typescript/bin/tsc6')],
};
const CONFIGS = [
  ['all', 'tsconfig.json', []],
  ['all-libcheck', 'tsconfig.json', ['--skipLibCheck', 'false']],
  ['app-libcheck', 'tsconfig.app.json', []],
  ['node-libcheck', 'tsconfig.node.json', []],
  ['storybook-skiplib', 'tsconfig.storybook.json', []],
];
const scrub = (s) => s.split(ROOT + '/').join('').split(ROOT).join('<spike>');
const tsc = (bin, args) => spawnSync(process.execPath, [...bin, ...args], { cwd: ROOT, encoding: 'utf8' });

const out = { cases: [] };
for (const [name, config, extra] of CONFIGS) {
  for (const [compiler, bin] of Object.entries(COMPILERS)) {
    const r = tsc(bin, ['-p', config, ...extra]);
    const text = scrub(r.stdout + r.stderr);
    const errors = [...text.matchAll(/^(.+?)\((\d+),(\d+)\): error (TS\d+)/gm)].map((m) => `${m[4]} ${m[1]}:${m[2]}:${m[3]}`);
    const files = scrub(tsc(bin, ['-p', config, ...extra, '--listFilesOnly']).stdout).split('\n').filter(Boolean);
    out.cases.push({
      name,
      config,
      extraArgs: extra,
      compiler,
      exit: r.status,
      errors,
      declarationFiles: files.filter((f) => f.endsWith('.d.ts')).length,
      astryxDeclarationFiles: files.filter((f) => f.includes('node_modules/@astryxdesign/') && f.endsWith('.d.ts')).length,
      storybookDeclarationFiles: files.filter((f) => /node_modules\/(@storybook|storybook)\//.test(f) && f.endsWith('.d.ts')).length,
      filesOutsideSpike: files.filter((f) => f.startsWith('/')).length,
    });
  }
}
writeFileSync(join(ROOT, 'results', 'typecheck.json'), JSON.stringify(out, null, 1) + '\n');
for (const c of out.cases) console.log(`${c.name.padEnd(18)} ${c.compiler} exit=${c.exit} errors=${c.errors.length} dts=${c.declarationFiles} astryx=${c.astryxDeclarationFiles} storybook=${c.storybookDeclarationFiles} outside=${c.filesOutsideSpike}`);
process.exit(out.cases.some((c) => c.exit !== 0 && c.name !== 'all-libcheck') ? 1 : 0);
