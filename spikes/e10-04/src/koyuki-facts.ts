// Records static facts about the installed koyuki package and the coexistence lockfile. Reads files only;
// nothing from koyuki is imported or executed. `--write` saves results/koyuki-facts.json.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PKG = join(ROOT, 'node_modules', 'koyuki');

/** runtime (non type-only) import graph of one entry: files reached and the external specifiers they load */
export function runtimeImports(entry: string): { files: number; external: string[] } {
  const seen = new Set<string>();
  const external = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^'";]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm)) {
      const spec = m[1] ?? m[2] ?? m[3]!;
      if (spec.startsWith('.')) walk(resolve(dirname(file), spec));
      else external.add(spec);
    }
  };
  walk(join(PKG, entry));
  return { files: seen.size, external: [...external].sort() };
}

export function koyukiFacts() {
  const pkg = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(ROOT, 'coexist', 'package-lock.json'), 'utf8'));
  const allow = JSON.parse(readFileSync(join(ROOT, '..', '..', 'packages', 'starter', 'dependency-allowlist.json'), 'utf8'));
  const listed = new Set<string>([...allow.packages, ...(allow.excluded ?? []), ...(allow.pending ?? [])].map((p: { name: string }) => p.name));
  const structure = readFileSync(join(PKG, 'dist', 'structure.d.ts'), 'utf8');
  const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
  return {
    version: pkg.version,
    license: pkg.license,
    dependencies: pkg.dependencies,
    peerDependencies: pkg.peerDependencies,
    engines: pkg.engines ?? null,
    exports: Object.keys(pkg.exports).sort(),
    readmeNodeRequirement: /Node\.js\s*26以上/.test(readme),
    readmeTypeScript: /typescript@([\d.]+)/.exec(readme)?.[1] ?? null,
    readmeStableClaim: /安定版は`koyuki@([\d.]+)`/.exec(readme)?.[1] ?? null,
    runtimeImports: {
      'koyuki/core': runtimeImports('dist/core.js'),
      koyuki: runtimeImports('dist/index.js'),
      'koyuki/react-server': runtimeImports('dist/react-server.js'),
    },
    stepNameType: /readonly name: string;/.test(readFileSync(join(PKG, 'dist', 'model.d.ts'), 'utf8')) ? 'string (not a literal type parameter)' : 'other',
    describeFlowIsRuntime: /export declare function describeFlow\(target: object/.test(structure),
    describeFlowDoc: /Static composition, not a domain state machine/.test(structure),
    starterAllowlist: Object.fromEntries(['koyuki', 'effect', 'react-reconciler', '@standard-schema/spec'].map((n) => [n, listed.has(n)])),
    coexistence: Object.fromEntries(
      Object.entries(lock.packages as Record<string, { version: string }>)
        .filter(([k]) => k)
        .map(([k, v]) => [k, v.version]),
    ),
    coexistLockSha256: createHash('sha256').update(readFileSync(join(ROOT, 'coexist', 'package-lock.json'))).digest('hex'),
  };
}

if (process.argv[1] === import.meta.filename) {
  const facts = koyukiFacts();
  console.log(JSON.stringify(facts, null, 2));
  if (process.argv.includes('--write')) writeFileSync(join(ROOT, 'results', 'koyuki-facts.json'), `${JSON.stringify(facts, null, 2)}\n`);
}
