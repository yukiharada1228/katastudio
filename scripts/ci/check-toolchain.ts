// Verifies the "two TypeScripts" setup (as in VideoQ): every script runs the native TypeScript 7 compiler, while
// `require('typescript')` (used by typescript-eslint) is the TypeScript 6 JS API, and type-aware lint rules fire.
// It also keeps the Analyzer's own TypeScript 6 engine (`ts6`, ADR-052) apart from both: pinned at 6.0.3 and never
// reached as `tsc`. node_modules/.bin/tsc is not trusted: both @typescript/native and ts6 provide a `tsc` bin and npm
// links whichever comes first (see scripts/ci/toolchain.ts), so scripts run TS7 by its path and this check verifies
// the scripts (root, every workspace, and the separate projects such as packages/starter) and that path.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { engineDeclarationProblems, ENGINE_ALIAS, ENGINE_VERSION, TSC7_ENTRY, tscCommand, tscInvocationProblems } from './toolchain.ts';
import { listSeparateProjects, listWorkspaces, readManifest } from './workspaces.ts';

const errors: string[] = [];
const root = process.cwd();

// (1) scripts: tsc only as `node <project root>/node_modules/@typescript/native/bin/tsc`
const rootManifest = readManifest(join(root, 'package.json'));
errors.push(...tscInvocationProblems(rootManifest.scripts, tscCommand('.', '.'), 'package.json'));
const workspaces = listWorkspaces(root);
for (const w of workspaces) {
  errors.push(...tscInvocationProblems(w.manifest.scripts, tscCommand('.', w.dir), `${w.dir}/package.json`));
  errors.push(...engineDeclarationProblems(w.manifest, `${w.dir}/package.json`));
}
for (const p of listSeparateProjects(root)) {
  errors.push(...tscInvocationProblems(p.manifest.scripts, tscCommand(p.dir, p.dir), `${p.dir}/package.json`));
  errors.push(...engineDeclarationProblems(p.manifest, `${p.dir}/package.json`));
}

// (2) the path the scripts use is the native TypeScript 7
const tsc7 = join(root, TSC7_ENTRY);
let tscVersion = '(missing)';
if (!existsSync(tsc7)) errors.push(`${TSC7_ENTRY} is missing (root devDependency @typescript/native; run npm ci)`);
else {
  tscVersion = execFileSync(process.execPath, [tsc7, '--version'], { encoding: 'utf8' }).trim();
  if (!/^Version 7\./.test(tscVersion)) errors.push(`${TSC7_ENTRY} must be the native TypeScript 7 (got "${tscVersion}")`);
}

// (3) the Analyzer's engine resolves, from each package that declares it, to exactly 6.0.3 (ADR-052)
for (const w of workspaces.filter((x) => x.manifest.dependencies?.[ENGINE_ALIAS])) {
  const pkg = createRequire(join(root, w.dir, 'package.json'))(`${ENGINE_ALIAS}/package.json`) as { name: string; version: string };
  if (pkg.name !== 'typescript' || pkg.version !== ENGINE_VERSION)
    errors.push(`${w.dir}: "${ENGINE_ALIAS}" must resolve to typescript@${ENGINE_VERSION} (got ${pkg.name}@${pkg.version})`);
}

// (4) resolve `typescript` the way typescript-eslint does (from its own folder)
const fromTsEslint = createRequire(createRequire(import.meta.url).resolve('typescript-eslint'));
const ts = fromTsEslint('typescript') as { version: string; createProgram?: unknown };
if (!ts.version.startsWith('6.') || typeof ts.createProgram !== 'function')
  errors.push(`require('typescript') must be the TypeScript 6 JS API with createProgram (got ${ts.version})`);

const probe = join(root, 'scripts/ci/__toolchain_probe__.ts');
writeFileSync(probe, 'async function f(): Promise<void> {}\nexport function g(): void {\n  f();\n}\n');
try {
  const [result] = await new ESLint({ cwd: root }).lintFiles([probe]);
  if (!result?.messages.some((m) => m.ruleId === '@typescript-eslint/no-floating-promises'))
    errors.push('type-aware lint rule @typescript-eslint/no-floating-promises did not fire on the probe');
} finally {
  rmSync(probe, { force: true });
}

if (errors.length) {
  for (const e of errors) console.error(`toolchain check failed: ${e}`);
  process.exit(1);
}
// informational only: which package won the .bin/tsc link (affects `npx tsc` typed by hand, not the scripts)
let binTsc = '(none)';
try {
  binTsc = readlinkSync(join(root, 'node_modules/.bin/tsc'));
} catch {
  // not a symlink (Windows shims) or absent
}
console.log(`toolchain check passed (${tscVersion} via ${TSC7_ENTRY}; TS API ${ts.version}; type-aware lint active; node_modules/.bin/tsc -> ${binTsc}, not used by scripts)`);
