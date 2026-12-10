// @katastudio/eslint-plugin-kata: the ESLint rules of KataStudio. E29-02: the type-aware db policy of ADR-019
// (forbidden APIs, allowed sql tag forms, direct driver use, unresolved cases, exception registry v1).
//
// Usage (flat config, typescript-eslint with type information):
//   import { dbPolicy } from '@katastudio/eslint-plugin-kata';
//   export default [ …, ...dbPolicy({ files: ['apps/**/*.ts', 'packages/**/*.ts'], persistence: { files: [...] }, … }) ];
//
// The layer boundary (Domain / Application / Presentation must not depend on the ORM or the binding) is not a rule
// here: it is the dependency evaluation of architecture/rules.json (E16-01, @katastudio/analyzer-ts), exposed for
// the db policy by the `@katastudio/eslint-plugin-kata/orm-boundary` entry. These rules only find forbidden calls.
import type { ESLint, Linter } from 'eslint';
import type { Layer } from './policy/analyze.ts';
import { NAMESPACE, RULE_NAMES } from './policy/catalog.ts';
import { rules, type DbPolicySettings } from './rules/db-policy.ts';

export { NAMESPACE, NON_EXCEPTABLE_APIS, NON_EXCEPTABLE_RULES, RULE_DOCS, RULE_NAMES, type RuleName } from './policy/catalog.ts';
export { classifySqlTemplate, type InterpolationKind, type SqlFormResult } from './policy/sql-form.ts';
export {
  findException,
  MAX_VALIDITY_DAYS,
  PURPOSES,
  unusedEntries,
  validateRegistry,
  validEntries,
  type ExceptionEntry,
  type Registry,
  type RegistryProblem,
} from './policy/exceptions.ts';
export type { DbPolicySettings, Layer };

export const plugin: ESLint.Plugin = {
  meta: { name: '@katastudio/eslint-plugin-kata', version: '0.0.0' },
  rules,
};

export default plugin;

export interface LayerFiles {
  files: string[];
  ignores?: string[];
}

export interface DbPolicyOptions {
  /** application code to check (TypeScript with type information) */
  files: string[];
  /** files never checked (tests, generated code); declarations (*.d.ts) are always skipped */
  ignores?: string[];
  /** persistence adapters: sql fragments allowed (ADR-019 D-3) */
  persistence?: LayerFiles;
  /** Drizzle schema files: sql fragments and DB-clock defaults allowed (D-3, D-4). Wins over persistence. */
  schema?: LayerFiles;
  /** composition root: drizzle-orm/d1 and drizzle(binding) only (D-2 (a), (e)). Wins over the others. */
  compositionRoot?: LayerFiles;
  /** project root that the registry's file and tests paths are relative to (default: ESLint's cwd) */
  root?: string;
  /** the parsed db-policy-exceptions.json (version 1) */
  registry?: unknown;
  /** YYYY-MM-DD for the registry expiry check; without it no entry waives anything */
  today?: string;
}

/**
 * Flat config blocks that enable every db-policy rule as an error on `files` and set the layer of each file through
 * settings['db-policy'].layer (later blocks win: persistence, then schema, then composition root).
 */
export function dbPolicy(options: DbPolicyOptions): Linter.Config[] {
  const ignores = ['**/*.d.ts', ...(options.ignores ?? [])];
  const base: DbPolicySettings = { layer: 'app' };
  if (options.root !== undefined) base.root = options.root;
  if (options.registry !== undefined) base.registry = options.registry;
  if (options.today !== undefined) base.today = options.today;
  const out: Linter.Config[] = [
    {
      name: `${NAMESPACE}/rules`,
      files: options.files,
      ignores,
      plugins: { [NAMESPACE]: plugin },
      rules: Object.fromEntries(RULE_NAMES.map((r) => [`${NAMESPACE}/${r}`, 'error'])),
      settings: { [NAMESPACE]: base },
    },
  ];
  const layers: [Layer, LayerFiles | undefined][] = [
    ['persistence', options.persistence],
    ['schema', options.schema],
    ['composition', options.compositionRoot],
  ];
  for (const [layer, spec] of layers) {
    if (!spec) continue;
    out.push({
      name: `${NAMESPACE}/layer-${layer}`,
      files: spec.files,
      ignores: [...ignores, ...(spec.ignores ?? [])],
      settings: { [NAMESPACE]: { layer } },
    });
  }
  return out;
}
