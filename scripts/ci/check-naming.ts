// Design doc §30: the former provisional command name `studio` must not appear as a public command in
// user-facing places (CLI bin, CLAUDE.md, Skills, Hooks, README, CI, UI). Internal paths such as
// apps/studio-web, packages/studio-ui and .studio/ are allowed.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackedFiles } from './tracked-files.ts';

const SUBCOMMANDS = 'init|add|generate|inspect|check|graph|doctor|list|search|diff|update|remove|skills|exec|--version|--help';
const PATTERNS: { re: RegExp; why: string }[] = [
  { re: new RegExp(`(?<![\\w./-])studio\\s+(?:${SUBCOMMANDS})(?![\\w-])`), why: '`studio <subcommand>` (use `kata`)' },
  { re: /\b(?:npx|bunx|npm\s+exec|pnpm\s+(?:exec|dlx)|yarn\s+dlx)\s+studio\b/, why: '`npx studio` and similar runners (use `kata`)' },
  { re: /^\s*\$\s+studio\b/, why: 'shell prompt `$ studio` (use `kata`)' },
  { re: /\.name\(\s*['"`]studio['"`]\s*\)/, why: 'CLI program name `studio` (use `kata`)' },
]; // package.json "bin" is checked structurally below

// Places that quote the rule or the received design text, not product output.
const EXCLUDED_PREFIXES = ['docs/', 'planning/', 'tests/fixtures/', 'node_modules/'];
const EXCLUDED_FILES = new Set(['scripts/ci/check-naming.ts', 'tests/ci/check-naming.test.ts']);
const TEXT_EXT = /\.(md|mdx|txt|json|jsonc|ya?ml|toml|ts|tsx|mts|cts|js|jsx|mjs|cjs|sh|py|html|css)$/;

export interface Finding { file: string; line: number; text: string; why: string }

export function findNaming(root: string, files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    if (EXCLUDED_FILES.has(file) || EXCLUDED_PREFIXES.some((p) => file.startsWith(p))) continue;
    const base = file.split('/').pop() ?? '';
    if (!TEXT_EXT.test(file) && base !== 'CLAUDE.md' && !/(^|\/)(hooks|bin)\//.test(file)) continue;
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    text.split('\n').forEach((line, i) => {
      for (const p of PATTERNS) if (p.re.test(line)) out.push({ file, line: i + 1, text: line.trim(), why: p.why });
    });
    if (base === 'package.json') {
      const manifest = JSON.parse(text) as { name?: string; bin?: unknown };
      // a string "bin" installs a command named after the package (without its scope)
      const names = typeof manifest.bin === 'string' ? [(manifest.name ?? '').split('/').pop() ?? ''] : Object.keys((manifest.bin as Record<string, string> | undefined) ?? {});
      for (const n of names) if (n === 'studio') out.push({ file, line: 1, text: `bin: ${n}`, why: 'bin name `studio` (use `kata`)' });
    }
  }
  return out;
}

if (import.meta.main) {
  const root = process.cwd();
  const findings = findNaming(root, trackedFiles(root));
  if (findings.length) {
    console.error(`naming check failed (${findings.length}): the provisional command name "studio" is not public (design doc §30)`);
    for (const f of findings) console.error(`  - ${f.file}:${f.line}: ${f.why}: ${f.text}`);
    process.exit(1);
  }
  console.log('naming check passed');
}
