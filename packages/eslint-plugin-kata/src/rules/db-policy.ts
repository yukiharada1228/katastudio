// The ESLint rules of the db policy (ADR-019). Every rule reads the same per-file analysis (policy/analyze.ts) and
// reports its own findings, so the rule id of each finding is the ESLint rule id and its position is the ESLint
// location. Findings waived by a valid exception entry (policy/exceptions.ts) are not reported.
//
// Settings (set by configs.dbPolicy, settings['db-policy']):
//   layer     'app' (default) | 'persistence' | 'schema' | 'composition'
//   root      project root the registry paths are relative to (default: ESLint's cwd)
//   registry  the parsed db-policy-exceptions.json (version 1), or absent
//   today     YYYY-MM-DD for the expiry check (required with a registry: the plugin never reads the clock)
import { relative, sep } from 'node:path';
import type { Rule } from 'eslint';
import type ts from 'typescript';
import { analyzeFile, isOutOfScope, type Finding, type Layer } from '../policy/analyze.ts';
import { NAMESPACE, RULE_DOCS, RULE_NAMES, type RuleName } from '../policy/catalog.ts';
import { findException, validateRegistry, validEntries, type ExceptionEntry } from '../policy/exceptions.ts';

export interface DbPolicySettings {
  layer?: Layer;
  root?: string;
  registry?: unknown;
  today?: string;
}

const LAYERS: ReadonlySet<string> = new Set(['app', 'persistence', 'schema', 'composition']);

const registryCache = new WeakMap<object, Map<string, ExceptionEntry[]>>();

function entriesOf(settings: DbPolicySettings, root: string): ExceptionEntry[] {
  const reg = settings.registry;
  if (reg === undefined || reg === null || typeof reg !== 'object') return [];
  // without a date nothing can be checked for expiry: no entry waives anything
  if (typeof settings.today !== 'string') return [];
  const key = `${root}\u0000${settings.today}`;
  let byKey = registryCache.get(reg);
  if (!byKey) {
    byKey = new Map();
    registryCache.set(reg, byKey);
  }
  let entries = byKey.get(key);
  if (!entries) {
    entries = validEntries(reg, validateRegistry(reg, root, settings.today));
    byKey.set(key, entries);
  }
  return entries;
}

function settingsOf(context: Rule.RuleContext): DbPolicySettings {
  const s: unknown = (context.settings as Record<string, unknown> | undefined)?.[NAMESPACE];
  return s !== null && typeof s === 'object' ? s : {};
}

function createRule(name: RuleName): Rule.RuleModule {
  return {
    meta: {
      type: 'problem',
      docs: { description: RULE_DOCS[name] },
      schema: [],
      messages: { finding: '{{message}} [api: {{api}}]', noTypes: '{{message}}' },
    },
    create(context) {
      return {
        Program(node) {
          const settings = settingsOf(context);
          const layer: Layer = settings.layer !== undefined && LAYERS.has(settings.layer) ? settings.layer : 'app';
          const services = context.sourceCode.parserServices as { program?: ts.Program | null } | undefined;
          const program = services?.program ?? null;
          const sf = program?.getSourceFile(context.filename);
          // ADR-019 D-6: what cannot be checked is unresolved and never passes. (a) No Program for the file. (b) An
          // isolated Program without module resolution: typescript-eslint builds one when it parses a file again in a
          // single run (an ESLint --fix cycle); imports are not resolved there, so the types would be missing.
          const unchecked = !program || !sf ? 'no type information for this file (it is not in a TypeScript project of the parser)'
            : program.getCompilerOptions().noResolve === true ? 'the parser gave an isolated TypeScript program without module resolution (a re-parse, e.g. during --fix)'
              : null;
          if (unchecked !== null || !program || !sf) {
            if (name === 'unresolved') {
              context.report({ node, messageId: 'noTypes', data: { message: `${unchecked ?? ''}: the db policy cannot be checked [api: no-type-information]` } });
            }
            return;
          }
          if (isOutOfScope(sf)) return;
          const root = settings.root ?? context.cwd;
          const file = relative(root, context.filename).split(sep).join('/');
          const entries = entriesOf(settings, root);
          let findings: Finding[];
          try {
            findings = analyzeFile(program, sf, layer);
          } catch {
            // a failure inside the TypeScript checker must not pass the file: report it as unresolved, nothing else
            if (name === 'unresolved') context.report({ node, messageId: 'noTypes', data: { message: 'the type analysis of this file failed: the db policy cannot be checked [api: analysis-error]' } });
            return;
          }
          for (const f of findings) {
            if (f.rule !== name) continue;
            if (findException(entries, file, f.rule, f.api)) continue;
            const s = sf.getLineAndCharacterOfPosition(f.start);
            const e = sf.getLineAndCharacterOfPosition(f.end);
            context.report({
              loc: { start: { line: s.line + 1, column: s.character }, end: { line: e.line + 1, column: e.character } },
              messageId: 'finding',
              data: { message: f.message, api: f.api },
            });
          }
        },
      };
    },
  };
}

export const rules: Readonly<Record<RuleName, Rule.RuleModule>> = Object.fromEntries(RULE_NAMES.map((n) => [n, createRule(n)])) as Record<RuleName, Rule.RuleModule>;
