// Usage: node check-isolation.mjs [label]
// C6 (version independence) under a real install: the analyzer is installed as a dependency of the analyzed app (as
// ADR-053 plans), next to the app's own TypeScript, with hoisting, dedupe and `overrides.typescript`. For each way of
// declaring the analyzer's engine dependency, a stub analyzer package is packed (npm pack, so it installs like a
// registry package, not as a symlink) and installed into a throwaway app; the stub reports which TypeScript it loads.
// Writes results/isolation-<label>.json. Needs network access to the npm registry. Nothing is installed globally.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { join, relative, resolve } from 'node:path';

const label = process.argv[2] ?? `${platform()}-${arch()}`;
const base = resolve('.gen/isolation');
rmSync(base, { recursive: true, force: true });
mkdirSync(base, { recursive: true });
const npm = (cwd, args) => execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (p, o) => {
  mkdirSync(resolve(p, '..'), { recursive: true });
  writeFileSync(p, typeof o === 'string' ? o : JSON.stringify(o, null, 2) + '\n');
};

// How the analyzer declares its engine. `id` is the module name the analyzer code requires.
const ANALYZERS = {
  // ADR-052 form: exact version under an alias name the app does not use
  alias: { id: 'ts6', deps: { ts6: 'npm:typescript@6.0.3' } },
  // the form this spike (and the repo root) uses: `typescript` = @typescript/typescript6 -> @typescript/old: npm:typescript@^6
  spikeForm: { id: 'typescript', deps: { typescript: 'npm:@typescript/typescript6@6.0.2' } },
  // negative control: plain `typescript` dependency
  plain: { id: 'typescript', deps: { typescript: '6.0.3' } },
};
const tgz = {};
for (const [name, a] of Object.entries(ANALYZERS)) {
  const dir = join(base, `analyzer-${name}`);
  write(join(dir, 'package.json'), { name: `analyzer-${name.toLowerCase()}`, version: '0.0.0', main: 'index.cjs', dependencies: a.deps });
  write(
    join(dir, 'index.cjs'),
    `const p = require.resolve('${a.id}/package.json');\nmodule.exports = { loaded: require('${a.id}').version, packageJson: require(p).version, path: p };\n`,
  );
  tgz[name] = join(base, npm(dir, ['pack', '--silent', '--pack-destination', base]).split('\n').pop());
}

// The analyzed app: its own TypeScript, optionally an override that rewrites every `typescript` in the tree.
const APPS = {
  'ts7-with-override': { devDependencies: { typescript: '7.0.2' }, overrides: { typescript: '7.0.2' } },
  'ts6.0.2-no-override': { devDependencies: { typescript: '6.0.2' } },
  'repo-root-form': { devDependencies: { typescript: 'npm:@typescript/typescript6@6.0.2' }, overrides: { typescript: '$typescript' } },
};

const cases = [];
for (const [appName, app] of Object.entries(APPS)) {
  for (const name of Object.keys(ANALYZERS)) {
    const dir = join(base, `app-${appName}-${name}`);
    const pkg = { name: 'app', private: true, ...app, devDependencies: { ...app.devDependencies, analyzer: `file:${relative(dir, tgz[name])}` } };
    write(join(dir, 'package.json'), pkg);
    let res;
    try {
      npm(dir, ['install', '--ignore-scripts', '--no-audit', '--no-fund']);
      const r = JSON.parse(execFileSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('analyzer')))"], { cwd: dir, encoding: 'utf8' }));
      const appTs = JSON.parse(readFileSync(join(dir, 'node_modules', 'typescript', 'package.json'), 'utf8')).version;
      res = { analyzerLoads: r.loaded, analyzerPath: relative(dir, r.path), appTypescript: appTs };
    } catch (e) {
      res = { error: String(e.stderr || e.message).split('\n').slice(0, 6).join('\n') };
    }
    const c = { app: appName, appPackageJson: { devDependencies: app.devDependencies, overrides: app.overrides ?? null }, analyzer: name, analyzerDeps: ANALYZERS[name].deps, ...res };
    cases.push(c);
    console.log(JSON.stringify(c));
  }
}
mkdirSync('results', { recursive: true });
const npmVersion = npm(base, ['--version']);
writeFileSync(join('results', `isolation-${label}.json`), JSON.stringify({ label, node: process.version, npm: npmVersion, cases }, null, 1) + '\n');
