// Verifies the "two TypeScripts" setup (as in VideoQ): `tsc` is the native TypeScript 7 binary, while
// `require('typescript')` (used by typescript-eslint) is the TypeScript 6 JS API, and type-aware lint rules fire.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';

const errors: string[] = [];
const root = process.cwd();

const tscVersion = execFileSync(join(root, 'node_modules/.bin/tsc'), ['--version'], { encoding: 'utf8' }).trim();
if (!/^Version 7\./.test(tscVersion)) errors.push(`tsc must be the native TypeScript 7 (got "${tscVersion}")`);

// resolve `typescript` the way typescript-eslint does (from its own folder)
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
console.log(`toolchain check passed (${tscVersion}; TS API ${ts.version}; type-aware lint active)`);
