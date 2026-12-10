// Runs ESLint with the db-policy rules on the fixture apps under tests/fixtures/db-policy/ (outside every workspace,
// so they are not linted or type-checked by the repository itself). Types come from the root node_modules
// (drizzle-orm 1.0.0-rc.6 and @cloudflare/workers-types, devDependencies of this package).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint, type Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { dbPolicy, type DbPolicyOptions } from '../src/index.ts';

export const FIXTURES = fileURLToPath(new URL('../../../tests/fixtures/db-policy/', import.meta.url));
export const APP = join(FIXTURES, 'app');
export const TODAY = '2026-12-10';

/** The layer globs of the fixture app: the starter layout (packages/starter/eslint.config.js, E29-01). */
export const APP_LAYERS: Omit<DbPolicyOptions, 'files'> = {
  ignores: ['test/**'],
  persistence: { files: ['packages/modules/*/adapters/**/*.ts', 'packages/platform/db/**/*.ts'], ignores: ['packages/modules/*/adapters/router.ts'] },
  schema: { files: ['packages/modules/*/adapters/schema.ts'] },
  compositionRoot: { files: ['apps/api/src/composition.ts', 'apps/api/src/composition-negative.ts'] },
};

export interface Message {
  file: string;
  line: number;
  column: number;
  endLine: number | undefined;
  ruleId: string | null;
  message: string;
  fatal: boolean;
}

export interface LintOptions {
  cwd?: string;
  /** typescript-eslint parserOptions; default: the fixture's tsconfig.json */
  parserOptions?: Linter.ParserOptions;
  policy?: Partial<DbPolicyOptions>;
  noInlineConfig?: boolean;
  patterns?: string[];
}

export async function lint(options: LintOptions = {}): Promise<{ messages: Message[]; files: string[] }> {
  const cwd = options.cwd ?? APP;
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.ts'],
        languageOptions: {
          parser: tseslint.parser,
          // The tests run several ESLint instances in one process, which is not one "single run" of typescript-eslint
          // (in CI it would infer one and re-parse a file of a second instance as an isolated program; see the
          // single-run test). Each instance gets the project Program.
          parserOptions: { disallowAutomaticSingleRunInference: true, ...(options.parserOptions ?? { project: './tsconfig.json', tsconfigRootDir: cwd }) },
        },
        linterOptions: { noInlineConfig: options.noInlineConfig ?? false, reportUnusedDisableDirectives: 'off' },
      },
      ...dbPolicy({ files: ['**/*.ts'], ...APP_LAYERS, ...options.policy }),
    ],
  });
  const results = await eslint.lintFiles(options.patterns ?? ['.']);
  const rel = (f: string) => relative(cwd, f).split(sep).join('/');
  // ESLint's own notice for a disable comment under noInlineConfig (ruleId null, not fatal) is not a finding
  const messages = results.flatMap((r) =>
    r.messages.filter((m) => m.ruleId !== null || m.fatal === true).map((m) => ({
      file: rel(r.filePath),
      line: m.line,
      column: m.column,
      endLine: m.endLine,
      ruleId: m.ruleId,
      message: m.message,
      fatal: m.fatal === true,
    })),
  );
  return { messages, files: results.map((r) => rel(r.filePath)).sort() };
}

/** `// <kind>: id id …` markers of the fixture files, as `file:line:ruleId`. */
export function markers(root: string, kind: 'expect' | 'expect-excepted'): Set<string> {
  const out = new Set<string>();
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.ts')) {
        readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          const m = new RegExp(`// ${kind}: (.*)$`).exec(line);
          if (m?.[1]) for (const r of m[1].trim().split(/\s+/)) out.add(`${relative(root, p).split(sep).join('/')}:${i + 1}:${r}`);
        });
      }
    }
  };
  for (const d of ['apps', 'packages']) walk(join(root, d));
  return out;
}

export const keyOf = (m: Message): string => `${m.file}:${m.line}:${m.ruleId ?? '(fatal)'}`;
