// architecture/rules.json: the versioned schema of the dependency rules of a generated app (ADR-041, ADR-006).
//
// The rules are data only. This module defines what a rules file may say, validates an untrusted one, classifies a
// project-relative path into exactly one (layer, module) and combines a project file with the policy fixed in the
// installed kata package. Extracting import edges and checking them against the rules is the analyzer's job (E16-01);
// the edge semantics the analyzer must implement are fixed here (`DEPENDENCY_EDGE_KINDS`, `isTypeOnlyEdge`) so that
// the template, the `kata` CLI, the analyzer, CI and the Skills read the same meaning.
//
// Principles:
// - Two axes: a file has a layer (element kind, from the path) and, inside `packages/modules/<module>/`, a module.
// - Nothing is allowed by omission. A layer without a dependency entry may import only itself; an unlisted external
//   package or module pair is a violation; a file in scope that no layer (or two layers) matches is a failure.
// - Unknown results (unclassified files, ambiguous classification, unresolved imports) are failures and can not be
//   waived by an exception.
// - Exceptions name one source file, one rule, a reason, an approver and an expiry date. Expired ones fail.
// - Duplicate names are refused instead of being merged: JSON objects silently keep the last duplicate key, so every
//   list that needs unique names is an array and duplicates are reported.
import { z, type core } from 'zod';
import { NPM_PACKAGE_NAME, pathProblem } from './text.ts';

// --- version ---------------------------------------------------------------------------------------------------

/** The rule-set version. Any change to what a rules file may say or to the meaning of a rule ID is a new version. */
export const RULES_VERSION = 'architecture-rules@1' as const;
export const SUPPORTED_RULES_VERSIONS: readonly string[] = [RULES_VERSION];

// --- rule IDs (ADR-041 (3), ADR-006) ---------------------------------------------------------------------------

export const RULE_GROUPS = ['place', 'dep', 'ext', 'mod', 'pub', 'cycle', 'chain', 'unknown'] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

/** `arch/<group>/<name>`, name in kebab-case. */
export const RULE_ID_FORMAT = new RegExp(`^arch/(${RULE_GROUPS.join('|')})/[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`);

/** Every rule of architecture-rules@1 and what it means. IDs are stable; a rename is a new rules version. */
export const RULE_CATALOG = {
  'arch/place/module-layout':
    'A file under a module root (packages/modules/<module>/) must match one of the module layers; a stray file there is a placement error.',
  'arch/place/composition-root':
    'Every composition-root layer must match at least one file. Only a composition root may import every layer (it wires Ports to Adapters).',
  'arch/dep/domain-pure': 'Domain imports only the layers listed for it (pure shared types). No external packages unless listed.',
  'arch/dep/application-ports': 'Application imports only Domain and pure shared types; I/O goes through the Ports it declares.',
  'arch/dep/adapter-inward': 'Outer layers (adapters, platform, public entry, api) import only the inner layers listed for them.',
  'arch/dep/http-adapter-no-persistence': 'A tRPC router imports use-cases, contracts and platform, never a persistence Adapter.',
  'arch/dep/web-type-only': 'The web app reaches the server only through the layers listed as type-only (a clause-level `import type { AppRouter }`).',
  'arch/ext/allowed-packages': 'A layer imports only the external packages (and `node:` builtins) listed for it.',
  'arch/mod/allowed-pairs': 'A dependency between two modules is allowed only for a listed (from, to) pair.',
  'arch/pub/index-only': 'Other modules and apps import a module only through its public entry (index.ts).',
  'arch/pub/no-self-index': 'A module does not import its own public entry.',
  'arch/cycle/runtime': 'No cycle among runtime (non type-only) file imports.',
  'arch/cycle/module': 'No cycle among module dependencies (type-only included).',
  'arch/chain/procedure-direct-call':
    'A tRPC procedure calls a use-case function directly; a string-keyed dispatch (`ctx.call("<name>")`) can not be followed statically and is reported.',
  'arch/unknown/unclassified':
    'A file in scope that no layer matches or that two layers match (ambiguous), a path that is not a normalized project-relative path, or an import from a file in scope to a project code file outside sources, is a failure.',
  'arch/unknown/unresolved': 'An import that can not be resolved statically (non-literal dynamic import, unresolved alias, missing file) is a failure.',
} as const satisfies Record<string, string>;

export type RuleId = keyof typeof RULE_CATALOG;
export const RULE_IDS = Object.keys(RULE_CATALOG).sort() as readonly RuleId[];
export const ruleGroup = (id: RuleId): RuleGroup => id.split('/')[1] as RuleGroup;

/** Rules whose results are never waivable: an unknown result is never a pass (§29.10, ADR-006). */
export const NON_WAIVABLE_GROUPS: readonly RuleGroup[] = ['unknown'];

// --- edge semantics (spec for the analyzer, from the corrected E10-01 extractor) --------------------------------

/**
 * Everything the analyzer must record as a dependency edge. A string literal specifier is required; anything else
 * (a non-literal `import(x)`) is an unresolved edge (`arch/unknown/unresolved`).
 *
 * - `import`       `import … from '…'`, `import '…'`
 * - `reexport`     `export … from '…'`
 * - `dynamic`      `import('…')` in an expression
 * - `require`      `import x = require('…')`
 * - `import-type`  `import('…').T` in a type position (ImportTypeNode)
 * - `jsdoc-import` a JSDoc `@import` tag
 * - `reference`    a triple-slash `/// <reference path="…" />`
 */
export const DEPENDENCY_EDGE_KINDS = ['import', 'reexport', 'dynamic', 'require', 'import-type', 'jsdoc-import', 'reference'] as const;
export type DependencyEdgeKind = (typeof DEPENDENCY_EDGE_KINDS)[number];

/**
 * Whether an edge is type-only, i.e. erased from the emitted JavaScript so the target is never loaded at runtime.
 * `clauseTypeOnly` is the `type` keyword on the whole declaration (`import type {…}`, `export type {…}`,
 * `import type x = require()`), never the inline modifiers of `import { type X }`: under verbatimModuleSyntax and
 * Node type stripping that becomes `import {} from '…'`, which still loads and runs the module (E10-01).
 * Type-only edges still count for layer, module, public-entry and module-cycle rules; only `arch/cycle/runtime`
 * and the `typeOnly` column of a dependency entry treat them differently.
 */
export function isTypeOnlyEdge(kind: DependencyEdgeKind, clauseTypeOnly: boolean): boolean {
  switch (kind) {
    case 'import':
    case 'reexport':
    case 'require':
      return clauseTypeOnly;
    case 'import-type':
    case 'jsdoc-import':
    case 'reference':
      return true;
    case 'dynamic':
      return false;
  }
}

// --- issues ----------------------------------------------------------------------------------------------------

export const RULES_ISSUE_CODES = [
  'schema', // wrong type, missing field, other structural problem
  'unknown-field', // an extra field
  'unsupported-rules-version', // version is not one this build understands
  'invalid-pattern', // a path pattern outside the glob subset (or an unsafe path)
  'invalid-path', // an exception path that is not a normalized project-relative file path
  'duplicate-id', // the same layer / exception id / dependency entry / pair / package twice
  'unknown-layer', // a reference to a layer that `layers` does not define
  'unknown-rule', // a well-formed rule ID that architecture-rules@1 does not define
  'wrong-rule-group', // a rule ID from another group where a specific group is required
  'missing-dependency-entry', // a layer (not a composition root) without a dependency entry
  'not-module-scoped', // a public-entry layer whose patterns do not capture {module}
  'invalid-pair', // a module pair from a module to itself
  'exception-without-expiry', // an exception without `expires`
  'exception-expired', // `expires` is before the validation date
  'non-waivable-rule', // an exception for an unknown/* rule
  'personal-data', // an e-mail address in an exception
] as const;
export type RulesIssueCode = (typeof RULES_ISSUE_CODES)[number];

export interface RulesIssue {
  code: RulesIssueCode;
  path: (string | number)[];
  message: string;
}

// --- patterns --------------------------------------------------------------------------------------------------

/** The module placeholder: one path segment, a kebab-case module name. */
export const MODULE_PLACEHOLDER = '{module}';
export const MODULE_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * Path patterns are project-relative POSIX globs with a small, fixed syntax:
 * `**` (a whole segment: zero or more directories, or anything when last), `*` (within one segment, no `/`),
 * `{module}` (a whole segment: one module name). No `?`, character classes, braces, negation or `..`.
 */
export function patternProblem(p: string): string | null {
  const base = pathProblem(p.replaceAll(MODULE_PLACEHOLDER, 'm').replaceAll('*', 'x'));
  if (base) return base.message;
  if (/[?[\]!]/.test(p)) return 'only "*", "**" and "{module}" are supported (no "?", "[", "]" or "!")';
  if (/[{}]/.test(p.replaceAll(MODULE_PLACEHOLDER, ''))) return 'braces are only allowed as the "{module}" placeholder';
  for (const seg of p.split('/')) {
    if (seg.includes('**') && seg !== '**') return '"**" must be a whole path segment';
    if (seg.includes(MODULE_PLACEHOLDER) && seg !== MODULE_PLACEHOLDER) return '"{module}" must be a whole path segment';
  }
  if (p.split(MODULE_PLACEHOLDER).length > 2) return '"{module}" may appear at most once';
  return null;
}

const escapeRe = (s: string) => s.replace(/[.+^$()|[\]\\{}]/g, '\\$&');

/** Compiles a validated pattern. The `module` group holds the `{module}` segment. */
export function compilePattern(p: string): RegExp {
  const segs = p.split('/');
  let re = '';
  segs.forEach((seg, i) => {
    const last = i === segs.length - 1;
    if (seg === '**') re += last ? '.*' : '(?:[^/]+/)*';
    else {
      re +=
        seg === MODULE_PLACEHOLDER
          ? '(?<module>[a-z][a-z0-9]*(?:-[a-z0-9]+)*)'
          : seg
              .split('*')
              .map(escapeRe)
              .join('[^/]*');
      if (!last) re += '/';
    }
  });
  return new RegExp(`^${re}$`);
}

// --- schema ----------------------------------------------------------------------------------------------------

const reason = (code: RulesIssueCode) => ({ params: { reason: code } });

const PatternSchema = z.string().superRefine((p, ctx) => {
  const m = patternProblem(p);
  if (m) ctx.addIssue({ code: 'custom', message: m, ...reason('invalid-pattern') });
});
const PatternsSchema = z.array(PatternSchema);
const NamesSchema = <T extends z.ZodType>(s: T) => z.array(s);

export const LayerNameSchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'must be a kebab-case layer name');
const ModuleNameSchema = z.string().regex(MODULE_NAME, 'must be a kebab-case module name');
const RuleIdSchema = z.string().regex(RULE_ID_FORMAT, 'must be arch/<group>/<kebab-name>');
const PlainText = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    // eslint-disable-next-line no-control-regex
    .refine((s) => !/[\u0000-\u001f\u007f-\u009f<>]/.test(s) && s === s.trim(), 'one line of plain text (no markup, no surrounding spaces)');
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const ISO_DATE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const PackageNameSchema = z
  .string()
  .refine((s) => NPM_PACKAGE_NAME.test(s) || /^node:[a-z][a-z0-9_/]*$/.test(s), 'must be an npm package name or a node: builtin');

export const ArchitectureRulesSchema = z.strictObject({
  version: z.literal(RULES_VERSION),
  description: PlainText(500).optional(),
  /** Files the rules apply to. Every included, non-excluded file must classify into exactly one layer. */
  sources: z.strictObject({ include: PatternsSchema.min(1), exclude: PatternsSchema }),
  /** Element kinds. A file belongs to a layer when it matches an `include` pattern and no `exclude` pattern. */
  layers: z
    .array(
      z.strictObject({
        name: LayerNameSchema,
        description: PlainText(300).optional(),
        include: PatternsSchema.min(1),
        exclude: PatternsSchema.optional(),
      }),
    )
    .min(1),
  /** Directories that hold modules. A file under one that matches no layer is `arch/place/module-layout`. */
  moduleRoots: PatternsSchema,
  /** Layers that wire Ports to Adapters and may import every layer. */
  compositionRoots: NamesSchema(LayerNameSchema),
  /** Per source layer: the layers it may import at runtime, and those it may import only type-only. */
  dependencies: z.array(
    z.strictObject({
      from: LayerNameSchema,
      rule: RuleIdSchema,
      runtime: NamesSchema(LayerNameSchema),
      typeOnly: NamesSchema(LayerNameSchema).optional(),
    }),
  ),
  /** Per source layer: the external packages it may import (`node:` builtins listed explicitly). */
  externals: z.array(z.strictObject({ from: LayerNameSchema, packages: NamesSchema(PackageNameSchema) })),
  /** Allowed module dependencies. Everything else between two modules is `arch/mod/allowed-pairs`. */
  modules: z.strictObject({ allowedPairs: z.array(z.strictObject({ from: ModuleNameSchema, to: ModuleNameSchema })) }),
  /** The only layers another module or an app may import (`arch/pub/index-only`). */
  publicEntry: z.strictObject({ layers: NamesSchema(LayerNameSchema).min(1), noSelfImport: z.boolean() }),
  /** Roles for `arch/chain/procedure-direct-call`. */
  chain: z.strictObject({ procedureLayers: NamesSchema(LayerNameSchema), useCaseLayers: NamesSchema(LayerNameSchema) }),
  /** File-level waivers. Each one names one file, one rule, a reason, an approver and an expiry date. */
  exceptions: z.array(
    z.strictObject({
      id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'must be a kebab-case id'),
      rule: RuleIdSchema,
      from: z.string(),
      /** a project-relative file, `external:<package>`, or null for a rule that has no target (e.g. a cycle) */
      to: z.string().nullable(),
      reason: PlainText(500),
      approvedBy: PlainText(100),
      /** last day (inclusive, YYYY-MM-DD, UTC) on which the exception applies */
      expires: z.string().regex(ISO_DATE, 'must be YYYY-MM-DD'),
    }),
  ),
});

export type ArchitectureRules = z.infer<typeof ArchitectureRulesSchema>;
export type RulesException = ArchitectureRules['exceptions'][number];
export type ModulePair = ArchitectureRules['modules']['allowedPairs'][number];

// --- validation ------------------------------------------------------------------------------------------------

export interface RulesValidationOptions {
  /** the validation date (YYYY-MM-DD, UTC). Exceptions whose `expires` is before it fail. */
  today: string;
}

export type RulesValidationResult = { ok: true; rules: ArchitectureRules } | { ok: false; issues: RulesIssue[] };

const toPath = (p: readonly PropertyKey[]): (string | number)[] => p.map((k) => (typeof k === 'number' ? k : String(k)));

function issueOfZod(i: core.$ZodIssue): RulesIssue {
  const path = toPath(i.path);
  let code: RulesIssueCode = 'schema';
  if (i.code === 'custom') {
    const r = (i.params as { reason?: unknown } | undefined)?.reason;
    if (typeof r === 'string' && (RULES_ISSUE_CODES as readonly string[]).includes(r)) code = r as RulesIssueCode;
  } else if (i.code === 'unrecognized_keys') code = 'unknown-field';
  else if (path[0] === 'exceptions' && path[2] === 'expires' && path.length === 3 && i.code === 'invalid_type') code = 'exception-without-expiry';
  const message = code === 'exception-without-expiry' ? 'an exception must have an expiry date (expires: YYYY-MM-DD)' : i.message;
  return { code, path, message };
}

const compareIssues = (a: RulesIssue, b: RulesIssue): number => {
  const ka = JSON.stringify(a.path);
  const kb = JSON.stringify(b.path);
  return ka < kb ? -1 : ka > kb ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
};

/**
 * Validates an untrusted rules value. A version other than architecture-rules@1 is refused before anything else,
 * so a rules file written for another analyzer is never read with this build's meaning.
 */
export function validateRules(value: unknown, options: RulesValidationOptions): RulesValidationResult {
  if (!ISO_DATE.test(options.today)) throw new Error(`validateRules: today must be YYYY-MM-DD, got ${JSON.stringify(options.today)}`);
  const version = (value as { version?: unknown } | null)?.version;
  if (value !== null && typeof value === 'object' && typeof version === 'string' && !SUPPORTED_RULES_VERSIONS.includes(version))
    return {
      ok: false,
      issues: [
        {
          code: 'unsupported-rules-version',
          path: ['version'],
          message: `rules version ${JSON.stringify(version)} is not supported; this analyzer supports ${SUPPORTED_RULES_VERSIONS.join(', ')}`,
        },
      ],
    };
  const parsed = ArchitectureRulesSchema.safeParse(value);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map(issueOfZod).sort(compareIssues) };
  const issues = semanticIssues(parsed.data, options.today);
  return issues.length ? { ok: false, issues: issues.sort(compareIssues) } : { ok: true, rules: parsed.data };
}

function semanticIssues(r: ArchitectureRules, today: string): RulesIssue[] {
  const out: RulesIssue[] = [];
  const add = (code: RulesIssueCode, path: (string | number)[], message: string) => out.push({ code, path, message });
  const dupes = <T>(items: readonly T[], key: (t: T) => string, path: (i: number) => (string | number)[], what: string) => {
    const seen = new Set<string>();
    items.forEach((t, i) => {
      const k = key(t);
      if (seen.has(k)) add('duplicate-id', path(i), `${what} ${k} appears more than once`);
      seen.add(k);
    });
  };

  const layers = new Set(r.layers.map((l) => l.name));
  const layerRef = (name: string, path: (string | number)[]) => {
    if (!layers.has(name)) add('unknown-layer', path, `layer ${JSON.stringify(name)} is not defined in layers`);
  };
  const refs = (names: readonly string[], path: (string | number)[]) => {
    names.forEach((n, i) => layerRef(n, [...path, i]));
    dupes(names, (n) => n, (i) => [...path, i], 'layer');
  };

  dupes(r.layers, (l) => l.name, (i) => ['layers', i, 'name'], 'layer');
  dupes(r.sources.include, (p) => p, (i) => ['sources', 'include', i], 'pattern');
  r.moduleRoots.forEach((p, i) => {
    if (!p.includes(MODULE_PLACEHOLDER)) add('invalid-pattern', ['moduleRoots', i], 'a module root must contain {module}');
  });

  refs(r.compositionRoots, ['compositionRoots']);
  const roots = new Set(r.compositionRoots);

  dupes(r.dependencies, (d) => d.from, (i) => ['dependencies', i, 'from'], 'dependency entry for layer');
  r.dependencies.forEach((d, i) => {
    layerRef(d.from, ['dependencies', i, 'from']);
    if (roots.has(d.from)) add('duplicate-id', ['dependencies', i, 'from'], `${d.from} is a composition root; it may import every layer and has no dependency entry`);
    ruleRef(d.rule, ['dependencies', i, 'rule'], 'dep');
    refs(d.runtime, ['dependencies', i, 'runtime']);
    refs(d.typeOnly ?? [], ['dependencies', i, 'typeOnly']);
    (d.typeOnly ?? []).forEach((n, j) => {
      if (d.runtime.includes(n)) add('duplicate-id', ['dependencies', i, 'typeOnly', j], `${n} is already allowed at runtime`);
    });
  });
  const withEntry = new Set(r.dependencies.map((d) => d.from));
  r.layers.forEach((l, i) => {
    if (!roots.has(l.name) && !withEntry.has(l.name))
      add('missing-dependency-entry', ['layers', i, 'name'], `layer ${l.name} has no dependency entry (write "runtime": [] to allow nothing)`);
  });

  dupes(r.externals, (e) => e.from, (i) => ['externals', i, 'from'], 'externals entry for layer');
  r.externals.forEach((e, i) => {
    layerRef(e.from, ['externals', i, 'from']);
    dupes(e.packages, (p) => p, (j) => ['externals', i, 'packages', j], 'package');
  });

  dupes(r.modules.allowedPairs, (p) => `${p.from}->${p.to}`, (i) => ['modules', 'allowedPairs', i], 'module pair');
  r.modules.allowedPairs.forEach((p, i) => {
    if (p.from === p.to) add('invalid-pair', ['modules', 'allowedPairs', i], `a module pair from ${p.from} to itself is meaningless`);
  });

  refs(r.publicEntry.layers, ['publicEntry', 'layers']);
  for (const [i, name] of r.publicEntry.layers.entries()) {
    const layer = r.layers.find((l) => l.name === name);
    if (layer && !layer.include.every((p) => p.includes(MODULE_PLACEHOLDER)))
      add('not-module-scoped', ['publicEntry', 'layers', i], `public entry layer ${name} must capture {module} in every include pattern`);
  }
  refs(r.chain.procedureLayers, ['chain', 'procedureLayers']);
  refs(r.chain.useCaseLayers, ['chain', 'useCaseLayers']);

  dupes(r.exceptions, (e) => e.id, (i) => ['exceptions', i, 'id'], 'exception id');
  r.exceptions.forEach((e, i) => {
    const p = ['exceptions', i];
    const known = ruleRef(e.rule, [...p, 'rule'], null);
    if (known && NON_WAIVABLE_GROUPS.includes(ruleGroup(known)))
      add('non-waivable-rule', [...p, 'rule'], `${e.rule} reports unknown results, which are never waived`);
    const fp = pathProblem(e.from);
    if (fp || e.from.includes('*')) add('invalid-path', [...p, 'from'], fp?.message ?? 'an exception names one file, not a pattern');
    if (e.to !== null && !e.to.startsWith('external:')) {
      const tp = pathProblem(e.to);
      if (tp || e.to.includes('*')) add('invalid-path', [...p, 'to'], tp?.message ?? 'an exception names one target file, not a pattern');
    } else if (e.to !== null && !NPM_PACKAGE_NAME.test(e.to.slice('external:'.length)) && !e.to.startsWith('external:node:'))
      add('invalid-path', [...p, 'to'], 'external:<package> must name an npm package or a node: builtin');
    for (const field of ['reason', 'approvedBy'] as const)
      if (EMAIL.test(e[field])) add('personal-data', [...p, field], `${field} must not contain an e-mail address (use a role or handle)`);
    if (!isRealDate(e.expires)) add('schema', [...p, 'expires'], `${e.expires} is not a calendar date`);
    else if (e.expires < today) add('exception-expired', [...p, 'expires'], `exception ${e.id} expired on ${e.expires} (validated on ${today})`);
  });
  return out;

  function ruleRef(id: string, path: (string | number)[], group: RuleGroup | null): RuleId | null {
    if (!(id in RULE_CATALOG)) {
      add('unknown-rule', path, `${id} is not a rule of ${RULES_VERSION}`);
      return null;
    }
    const known = id as RuleId;
    if (group && ruleGroup(known) !== group) add('wrong-rule-group', path, `${id} is not in the ${group} group`);
    return known;
  }
}

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// --- classification --------------------------------------------------------------------------------------------

export interface LayerMatch {
  layer: string;
  module: string | null;
}

export type Classification =
  | { status: 'out-of-scope' }
  | { status: 'classified'; layer: string; module: string | null }
  /** no layer matches; `rule` is module-layout under a module root, unknown/unclassified elsewhere */
  | { status: 'unclassified'; rule: 'arch/place/module-layout' | 'arch/unknown/unclassified' }
  /** two or more layers match: refused, never resolved by order (`arch/unknown/unclassified`) */
  | { status: 'ambiguous'; rule: 'arch/unknown/unclassified'; candidates: LayerMatch[] }
  /** not a normalized project-relative POSIX path (`..`, `./`, absolute, `\\`): refused, never classified */
  | { status: 'invalid-path'; rule: 'arch/unknown/unclassified'; message: string }
  /** (edge targets only, `classifyEdgeTarget`) a project code file outside sources reached from a file in scope */
  | { status: 'outside-sources'; rule: 'arch/unknown/unclassified' };

/**
 * Extensions of files that can hold code (and so further imports). A code file under a module root is always in
 * scope unless excluded, and an import into a code file outside sources is a failure (`classifyEdgeTarget`).
 */
export const CODE_FILE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'] as const;
export const isCodeFile = (path: string): boolean => CODE_FILE_EXTENSIONS.some((e) => path.endsWith(e));

const matchAny = (patterns: readonly string[], path: string): RegExpExecArray | null => {
  for (const p of patterns) {
    const m = compilePattern(p).exec(path);
    if (m) return m;
  }
  return null;
};

const underModuleRoot = (rules: ArchitectureRules, path: string) => matchAny(rules.moduleRoots.map((r) => `${r}/**`), path) !== null;

/**
 * Classifies a project-relative path. Classification does not depend on the order of `layers`: a path that two
 * layers match is ambiguous and fails, so a new pattern can never silently take files from another layer.
 * The path must already be normalized (see `toContractPath`); anything `pathProblem` flags is refused, because the
 * glob `**` would otherwise match `..` segments and classify a file by a directory it is not in.
 */
export function classifyFile(rules: ArchitectureRules, path: string): Classification {
  const problem = pathProblem(path);
  if (problem) return { status: 'invalid-path', rule: 'arch/unknown/unclassified', message: problem.message };
  if (matchAny(rules.sources.exclude, path)) return { status: 'out-of-scope' };
  if (!matchAny(rules.sources.include, path)) {
    // a code file under a module root can not leave the rules by its extension or by a narrow include
    if (isCodeFile(path) && underModuleRoot(rules, path)) return { status: 'unclassified', rule: 'arch/place/module-layout' };
    return { status: 'out-of-scope' };
  }
  const hits: LayerMatch[] = [];
  for (const l of rules.layers) {
    const m = matchAny(l.include, path);
    if (m && !matchAny(l.exclude ?? [], path)) hits.push({ layer: l.name, module: m.groups?.['module'] ?? null });
  }
  const [only] = hits;
  if (only && hits.length === 1) return { status: 'classified', layer: only.layer, module: only.module };
  if (hits.length > 1) return { status: 'ambiguous', rule: 'arch/unknown/unclassified', candidates: hits };
  return { status: 'unclassified', rule: underModuleRoot(rules, path) ? 'arch/place/module-layout' : 'arch/unknown/unclassified' };
}

/**
 * Classifies the resolved target of an import from a file in scope. Only for targets that resolve to a project file
 * (relative specifiers, aliases); a bare package specifier is an external and is checked against `externals`.
 * An excluded or unincluded code file (a test, a `.js` helper, a file under node_modules reached by a relative
 * path) is `outside-sources` and fails, so a file in scope can not route a forbidden dependency through a file the
 * rules do not check. Non-code assets (`.css`, `.json`, …) hold no imports and stay `out-of-scope`.
 */
export function classifyEdgeTarget(rules: ArchitectureRules, path: string): Classification {
  const c = classifyFile(rules, path);
  if (c.status === 'out-of-scope' && isCodeFile(path)) return { status: 'outside-sources', rule: 'arch/unknown/unclassified' };
  return c;
}

/**
 * A module manifest declares the layer of each file it places; the declaration must agree with rules.json.
 * Returns null when it does, or the reason it does not.
 */
export function checkDeclaredLayer(rules: ArchitectureRules, path: string, declaredLayer: string): string | null {
  const c = classifyFile(rules, path);
  if (c.status === 'invalid-path') return `${JSON.stringify(path)} is not a normalized project-relative path: ${c.message}`;
  if (c.status === 'classified') return c.layer === declaredLayer ? null : `${path} is declared as ${declaredLayer} but rules.json classifies it as ${c.layer}`;
  if (c.status === 'ambiguous') return `${path} matches several layers (${c.candidates.map((h) => h.layer).join(', ')})`;
  if (c.status === 'out-of-scope') return `${path} is outside sources, so it can not be declared as ${declaredLayer}`;
  return `${path} matches no layer (${c.rule})`;
}

// --- fixed policy and project rules -----------------------------------------------------------------------------

/** Approvals recorded outside the project (in the Studio's own state), never in the editable project files. */
export interface PolicyApprovals {
  exceptions: readonly RulesException[];
  modulePairs: readonly ModulePair[];
}

export interface EffectivePolicy {
  rules: ArchitectureRules;
  /** project settings that were not applied because they would relax the fixed policy */
  ignored: { path: (string | number)[]; message: string }[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const intersect = (fixed: readonly string[], project: readonly string[] | undefined) =>
  project === undefined ? [...fixed] : fixed.filter((x) => project.includes(x));

/**
 * The rules used for the Studio's "verified" result (E36-03): the policy fixed in the installed kata package,
 * tightened by the project's rules.json. The project file is edited by the user and Claude Code, so it can only
 * remove allowances; its layers, exclusions and composition roots never replace the fixed ones, and its module
 * pairs and exceptions apply only when the same entry is in `approvals`. Local `kata check` uses the project file
 * as written; the two results are shown separately.
 */
export function effectivePolicy(fixed: ArchitectureRules, project: ArchitectureRules, approvals: PolicyApprovals): EffectivePolicy {
  const ignored: EffectivePolicy['ignored'] = [];
  const note = (path: (string | number)[], message: string) => ignored.push({ path, message });
  if (!same(project.layers, fixed.layers)) note(['layers'], 'project layers differ from the fixed policy; the fixed classification is used');
  if (!same(project.moduleRoots, fixed.moduleRoots)) note(['moduleRoots'], 'project module roots differ; the fixed ones are used');
  if (!same(project.sources.exclude, fixed.sources.exclude)) note(['sources', 'exclude'], 'project exclusions are not applied');
  if (!same(project.chain, fixed.chain) || !same(project.publicEntry.layers, fixed.publicEntry.layers))
    note(['chain'], 'project chain roles and public entry layers are not applied');
  if (!same(project.compositionRoots, fixed.compositionRoots)) note(['compositionRoots'], 'project composition roots differ; the fixed ones are used');

  const dependencies = fixed.dependencies.map((d) => {
    const p = project.dependencies.find((x) => x.from === d.from);
    if (!p) return d;
    const fixedAll = [...d.runtime, ...(d.typeOnly ?? [])];
    const projectAll = [...p.runtime, ...(p.typeOnly ?? [])];
    const runtime = d.runtime.filter((x) => p.runtime.includes(x));
    const typeOnly = fixedAll.filter((x) => projectAll.includes(x) && !runtime.includes(x));
    const wider = projectAll.filter((x) => !fixedAll.includes(x) || (p.runtime.includes(x) && !d.runtime.includes(x)));
    if (wider.length) note(['dependencies', d.from], `allowances not in the fixed policy: ${wider.join(', ')}`);
    return typeOnly.length ? { ...d, runtime, typeOnly } : { from: d.from, rule: d.rule, runtime };
  });
  const externals = fixed.externals.map((e) => {
    const p = project.externals.find((x) => x.from === e.from);
    const extra = (p?.packages ?? []).filter((x) => !e.packages.includes(x));
    if (extra.length) note(['externals', e.from], `packages not in the fixed policy: ${extra.join(', ')}`);
    return { from: e.from, packages: intersect(e.packages, p?.packages) };
  });
  for (const p of project.externals) if (!fixed.externals.some((e) => e.from === p.from)) note(['externals', p.from], 'layer has no externals in the fixed policy');

  const approvedPair = (x: ModulePair) => approvals.modulePairs.some((a) => a.from === x.from && a.to === x.to);
  const allowedPairs = project.modules.allowedPairs.filter((x) => {
    if (!approvedPair(x)) note(['modules', 'allowedPairs', `${x.from}->${x.to}`], 'module pair is not approved');
    return approvedPair(x);
  });
  const exceptions = project.exceptions.filter((x) => {
    const ok = approvals.exceptions.some((a) => same(a, x));
    if (!ok) note(['exceptions', x.id], 'exception has no matching approval record');
    return ok;
  });

  return {
    rules: {
      ...fixed,
      sources: { include: [...new Set([...fixed.sources.include, ...project.sources.include])], exclude: [...fixed.sources.exclude] },
      dependencies,
      externals,
      modules: { allowedPairs },
      publicEntry: { layers: [...fixed.publicEntry.layers], noSelfImport: fixed.publicEntry.noSelfImport || project.publicEntry.noSelfImport },
      exceptions,
    },
    ignored,
  };
}
