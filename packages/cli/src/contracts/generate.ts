// Contract of `kata generate` (ADR-027, design §24.2 as adapted to ADR-041): the four kinds, how a name is
// accepted, where each kind's files go and in which layer, the preconditions, the diagnostics and the strict
// `--json` payload. Data shapes and pure functions only; no I/O. The engine (E32-03) reads the disk, runs the
// templates in a virtual tree once (ADR-024), and reports through this contract; the templates themselves are
// E35-02 (domain), E35-05 (use-case), E35-03 (repository) and E35-06 (router).
//
// Layout follows ADR-041 (`packages/modules/<context>/{domain,application,adapters}`), not the older
// `packages/domain/<context>/` paths of design §24.2. Layer names are those of `architecture/rules.json`
// (`architecture-rules@1`, ADR-006), so `checkDeclaredLayer` can confirm each planned path.
//
// A generated file is a skeleton: TODO markers and `it.todo` tests, never a finished business feature.
import { z } from 'zod';
import { MULTI_LINE_PATTERN } from './common.ts';
import { RESERVED_MODULE_NAMES } from './manifest.ts';
import { CommandOutputSchema } from './output.ts';
import { foldPath, ProjectTargetPathSchema, relativePathProblem } from './paths.ts';

export const GENERATE_KINDS = ['domain', 'use-case', 'repository', 'router'] as const;
export type GenerateKind = (typeof GENERATE_KINDS)[number];

/** Version of the template set; part of every plan, so a template change changes the planDigest. */
export const GENERATE_TEMPLATE_VERSION = 'generate-templates@1';
/** The only architecture rule set the templates are written against (ADR-006, ADR-041). */
export const GENERATE_RULES_VERSION = 'architecture-rules@1';

// ---------------------------------------------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------------------------------------------

/**
 * Canonical name segment: lower-case kebab-case where every hyphen-separated part starts with a letter. The
 * second condition makes the kebab → camelCase mapping injective (`a-b1` and `a-b-1` would both be `aB1`), so two
 * distinct names never produce the same identifier, router key or file name.
 */
export const GENERATE_NAME_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/;
export const GENERATE_NAME_MIN = 2;
export const GENERATE_NAME_MAX = 32;

/** Module (context) names that are layout words, tool names or names the starter already uses for something else. */
export const RESERVED_GENERATE_MODULE_NAMES: ReadonlySet<string> = new Set([
  ...RESERVED_MODULE_NAMES, // core, database, kata, studio, katastudio, registry, shared, platform (ADR-023)
  // ADR-041 layout words: a module named after a layer or a fixed file reads as part of the layout.
  'modules', 'domain', 'application', 'adapters', 'adapter', 'contracts', 'index', 'router', 'routers', 'ports',
  'schema', 'composition', 'test', 'tests', 'fixtures', 'src', 'dist',
  // Application roots and the composition-root names (`AppDeps`, `AppRouter`, `createAppRouter`).
  'api', 'web', 'app', 'apps', 'packages',
]);

/**
 * Property keys neither a module nor a use-case action may produce. The module name is a router key and an
 * `AppDeps` key, and the action is a procedure key: the tRPC reserved router keys (@trpc/server 11.32.2
 * `src/unstable-core-do-not-import/router.ts` `reservedWords`: then, call, apply — `t.router()` throws on them)
 * and `Object.prototype` members (a key of that name shadows them).
 */
export const RESERVED_GENERATE_KEYS: ReadonlySet<string> = new Set([
  'then', 'call', 'apply',
  'constructor', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', 'toString', 'valueOf',
]);

/**
 * camelCase identifiers a module may not produce, because the module name also becomes a variable and a parameter
 * name: JavaScript/TypeScript reserved and contextual words and the local names the templates use. An action
 * never stands alone as an identifier (`booking/delete` → `deleteBooking`), so these do not apply to actions.
 */
export const RESERVED_GENERATE_IDENTIFIERS: ReadonlySet<string> = new Set([
  // ECMAScript reserved words, strict-mode and future reserved words, literals.
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else',
  'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new',
  'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with',
  'yield', 'let', 'static', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'arguments',
  'eval', 'undefined', 'globalThis',
  // TypeScript contextual keywords and primitive type names.
  'abstract', 'accessor', 'any', 'as', 'asserts', 'async', 'bigint', 'boolean', 'declare', 'from', 'get', 'global',
  'infer', 'is', 'keyof', 'module', 'namespace', 'never', 'number', 'object', 'of', 'out', 'override', 'readonly',
  'require', 'satisfies', 'set', 'string', 'symbol', 'type', 'unique', 'unknown', 'using',
  // Local names in the templates (imports and parameters).
  'ok', 'err', 'deps', 'input', 'ctx', 'db', 'env', 'platform', 'compose', 'procedure',
]);

/**
 * PascalCase type names a module may not produce: global and library types the generated files use, the
 * domain-kit markers (ADR-007), and the starter's own names in the files a kind edits. A module `promise` would
 * otherwise declare `type Promise = Entity<…>` and shadow the global in its own domain file.
 */
export const RESERVED_GENERATE_TYPE_NAMES: ReadonlySet<string> = new Set([
  'Object', 'Function', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Promise', 'Error', 'Date', 'Map',
  'Set', 'WeakMap', 'WeakSet', 'RegExp', 'Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Exclude',
  'Extract', 'Awaited', 'ReturnType', 'NonNullable', 'Request', 'Response', 'Headers', 'Url',
  'Result', 'Entity', 'ValueObject', 'State', 'DomainError', 'Operation', 'ApplicationError',
  'Db', 'Platform', 'Bindings', 'AppDeps', 'AppRouter', 'TrpcContext',
]);

export const toCamel = (kebab: string): string => kebab.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
export const toPascal = (kebab: string): string => {
  const camel = toCamel(kebab);
  return camel.charAt(0).toUpperCase() + camel.slice(1);
};

/**
 * Why a raw name is refused. The reasons never contain the raw value (ADR-025: a secret typed in the wrong place
 * must not reappear in output or logs).
 */
export type GenerateNameProblem =
  | 'empty'
  | 'control-character'
  | 'not-nfc'
  | 'absolute'
  | 'backslash'
  | 'traversal'
  | 'empty-or-dot-segment'
  | 'wrong-arity'
  | 'not-kebab-case'
  | 'too-short'
  | 'too-long'
  | 'reserved'
  | 'case-collision';

export interface GenerateTarget {
  kind: GenerateKind;
  /** Context directory under `packages/modules/` (ADR-041). */
  module: string;
  /** Action of a use-case (`create` in `booking/create`); null for the other kinds. */
  action: string | null;
}

export type GenerateNameResult =
  | { ok: true; target: GenerateTarget }
  | {
      ok: false;
      problem: GenerateNameProblem;
      /** Which segment was refused. */
      segment: 'name' | 'module' | 'action';
      /** The canonical spelling when one exists; it is a suggestion only, never applied silently. */
      suggestion: string | null;
    };

/** Lower-case kebab form of a camel/Pascal/snake/space spelling, or null if that still is not canonical. */
export function suggestGenerateName(raw: string): string | null {
  const kebab = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
  return GENERATE_NAME_PATTERN.test(kebab) && kebab.length >= GENERATE_NAME_MIN && kebab.length <= GENERATE_NAME_MAX ? kebab : null;
}

function segmentProblem(s: string, role: 'module' | 'action'): GenerateNameProblem | null {
  if (!GENERATE_NAME_PATTERN.test(s)) return 'not-kebab-case';
  if (s.length < GENERATE_NAME_MIN) return 'too-short';
  if (s.length > GENERATE_NAME_MAX) return 'too-long';
  // Windows device names (con, nul, com1, …) as a file or directory name, by the path rules of ADR-023.
  if (relativePathProblem(s) === 'reserved-name') return 'reserved';
  if (RESERVED_GENERATE_KEYS.has(toCamel(s))) return 'reserved';
  if (
    role === 'module' &&
    (RESERVED_GENERATE_MODULE_NAMES.has(s) || RESERVED_GENERATE_IDENTIFIERS.has(toCamel(s)) || RESERVED_GENERATE_TYPE_NAMES.has(toPascal(s)))
  )
    return 'reserved';
  return null;
}

/**
 * Parses the name argument of `kata generate <kind> <name>`. `domain`, `repository` and `router` take `<module>`;
 * `use-case` takes `<module>/<action>`. The input must already be canonical: nothing is lower-cased, trimmed or
 * transliterated, because a silent rewrite can make two inputs mean the same module. `existingModules` are the
 * directory names under `packages/modules/` as read from disk (any spelling); a name equal to one of them after
 * case folding but spelled differently is a case collision (APFS and NTFS are case-insensitive by default).
 */
export function parseGenerateTarget(kind: GenerateKind, raw: string, existingModules: readonly string[] = []): GenerateNameResult {
  const fail = (problem: GenerateNameProblem, segment: 'name' | 'module' | 'action' = 'name', suggestion: string | null = null): GenerateNameResult => ({
    ok: false,
    problem,
    segment,
    suggestion,
  });
  if (raw.length === 0) return fail('empty');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(raw)) return fail('control-character');
  if (raw.normalize('NFC') !== raw) return fail('not-nfc');
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) return fail('absolute');
  if (raw.includes('\\')) return fail('backslash');
  const parts = raw.split('/');
  if (parts.includes('..')) return fail('traversal');
  if (parts.some((p) => p === '' || p === '.')) return fail('empty-or-dot-segment');
  if (parts.length !== (kind === 'use-case' ? 2 : 1)) return fail('wrong-arity');
  const [module, action] = parts as [string, string | undefined];
  const mp = segmentProblem(module, 'module');
  if (mp) return fail(mp, 'module', mp === 'not-kebab-case' ? suggestGenerateName(module) : null);
  if (action !== undefined) {
    const ap = segmentProblem(action, 'action');
    if (ap) return fail(ap, 'action', ap === 'not-kebab-case' ? suggestGenerateName(action) : null);
  }
  const folded = foldPath(module);
  if (existingModules.some((e) => foldPath(e) === folded && e !== module)) return fail('case-collision', 'module');
  return { ok: true, target: { kind, module, action: action ?? null } };
}

// ---------------------------------------------------------------------------------------------------------------
// Identifiers and file plan
// ---------------------------------------------------------------------------------------------------------------

export interface GenerateIdentifiers {
  /** Router key, `AppDeps` key and variable stem: `booking`, `onlinePayment`. */
  module: string;
  /** Type stem: `Booking` → `Booking`, `BookingId`, `BookingError`, `BookingDeps`, `BookingRepository`. */
  type: string;
  /** Use-case file stem `<action>-<module>` (`cancel-booking`); null for other kinds. */
  useCaseFile: string | null;
  /** Use-case function `<action><Module>` (`cancelBooking`); null for other kinds. */
  useCaseFunction: string | null;
}

export function generateIdentifiers(t: GenerateTarget): GenerateIdentifiers {
  const useCaseFile = t.action === null ? null : `${t.action}-${t.module}`;
  return {
    module: toCamel(t.module),
    type: toPascal(t.module),
    useCaseFile,
    useCaseFunction: useCaseFile === null ? null : toCamel(useCaseFile),
  };
}

/** Layer names of `architecture/rules.json` (architecture-rules@1), plus `test` for the excluded test directory. */
export const GENERATED_LAYERS = ['domain', 'application', 'contracts', 'http-adapter', 'adapter', 'module-public', 'api-router', 'composition', 'test'] as const;
export type GeneratedLayer = (typeof GENERATED_LAYERS)[number];

/**
 * How a planned file is written.
 * - create: the whole file comes from the template. Written only when absent. When present with other content it
 *   is never overwritten: it is reported as drift (the user owns it from the moment it was generated).
 * - create-or-insert: created from the template when absent; when present, the generator inserts declarations at
 *   fixed anchors (an exported interface, an export line) and leaves the rest untouched.
 * - insert: the file must exist (starter or earlier kind); declarations are inserted at fixed anchors. An anchor the
 *   generator cannot find by its AST shape stops the plan (`kata/generate/anchor-not-found`); it never guesses.
 */
export const GENERATE_WRITE_MODES = ['create', 'create-or-insert', 'insert'] as const;
export type GenerateWriteMode = (typeof GENERATE_WRITE_MODES)[number];

/** Integration points a kind may edit (the IDs and files of ADR-023 `INTEGRATION_POINTS`). */
export const GENERATE_INTEGRATION_POINTS = {
  'api-router': 'apps/api/src/router.ts',
  'api-composition-root': 'apps/api/src/composition.ts',
} as const;
export type GenerateIntegrationPoint = keyof typeof GENERATE_INTEGRATION_POINTS;

/**
 * When an entry applies. `always`, or `module-wired`: only when the module is already registered in the
 * composition root (its router was generated earlier). The condition is decided from the disk before planning,
 * so the plan is still a function of (kind, name, options, disk).
 */
export const GENERATE_FILE_CONDITIONS = ['always', 'module-wired'] as const;
export type GenerateFileCondition = (typeof GENERATE_FILE_CONDITIONS)[number];

export interface GeneratedFileSpec {
  path: string;
  layer: GeneratedLayer;
  mode: GenerateWriteMode;
  integrationPoint: GenerateIntegrationPoint | null;
  condition: GenerateFileCondition;
  /** What the template puts there (or inserts), in words; the exact text is the template's (E35-02/03/05/06). */
  declares: string;
}

/**
 * The files of one kind, in a fixed order. This is the normative path table of ADR-027; applied to the booking
 * fixture (packages/starter/test/fixtures/booking) it yields its file names, except where noted in ADR-027.
 */
export function generateFilePlan(t: GenerateTarget): GeneratedFileSpec[] {
  const m = `packages/modules/${t.module}`;
  const id = generateIdentifiers(t);
  const f = (path: string, layer: GeneratedLayer, mode: GenerateWriteMode, declares: string, extra: Partial<GeneratedFileSpec> = {}): GeneratedFileSpec => ({
    path,
    layer,
    mode,
    integrationPoint: null,
    condition: 'always',
    declares,
    ...extra,
  });
  switch (t.kind) {
    case 'domain':
      return [
        f(`${m}/domain/${t.module}.ts`, 'domain', 'create', `domain-kit markers ${id.type}Id (ValueObject), ${id.type} (Entity), ${id.type}Error (DomainError) with TODO; no package import`),
        f(`${m}/index.ts`, 'module-public', 'create', 'public entry with no exports yet (export {})'),
        f(`${m}/test/domain.unit.test.ts`, 'test', 'create', 'it.todo for the domain rules'),
      ];
    case 'use-case': {
      const u = id.useCaseFile!;
      return [
        f(`${m}/application/${u}.ts`, 'application', 'create', `async ${id.useCaseFunction}(deps: ${id.type}Deps, input): Promise<Result<…>> with an explicit return type and a TODO body; imports domain and shared only`),
        f(`${m}/application/ports.ts`, 'application', 'create-or-insert', `export interface ${id.type}Deps (created empty-safe if absent)`),
        f(`${m}/test/${u}.unit.test.ts`, 'test', 'create', `it.todo for ${id.useCaseFunction}`),
      ];
    }
    case 'repository':
      return [
        f(`${m}/application/ports.ts`, 'application', 'create-or-insert', `export interface ${id.type}Repository; ${id.type}Deps gains readonly repository: ${id.type}Repository`),
        f(`${m}/adapters/drizzle-${t.module}-repository.ts`, 'adapter', 'create', `createDrizzle${id.type}Repository(db: Db): ${id.type}Repository with TODO methods; reads no table it does not import from ./schema`),
        f(`${m}/adapters/in-memory-${t.module}-repository.ts`, 'adapter', 'create', `createInMemory${id.type}Repository(): ${id.type}Repository for tests`),
        f(`${m}/test/${t.module}-repository.test.ts`, 'test', 'create', 'contract test skeleton run against both adapters (it.todo)'),
        f(`${m}/index.ts`, 'module-public', 'insert', `export { createDrizzle${id.type}Repository }; export type { ${id.type}Repository }`),
        f(GENERATE_INTEGRATION_POINTS['api-composition-root'], 'composition', 'insert', `repository: createDrizzle${id.type}Repository(platform.db) in the ${id.module} deps`, {
          integrationPoint: 'api-composition-root',
          condition: 'module-wired',
        }),
      ];
    case 'router':
      return [
        f(`${m}/contracts.ts`, 'contracts', 'create-or-insert', 'one Zod input schema per routed use-case (<useCaseFunction>Input), TODO fields'),
        f(`${m}/adapters/router.ts`, 'http-adapter', 'create', `${id.module}Router(deps: ${id.type}Deps) with one procedure per use-case (key = camelCase action) calling the use-case directly (C2); access as chosen`),
        f(`${m}/index.ts`, 'module-public', 'insert', `export { ${id.module}Router }; export type { ${id.type}Deps }`),
        f(GENERATE_INTEGRATION_POINTS['api-router'], 'api-router', 'insert', `AppDeps.${id.module}: ${id.type}Deps and ${id.module}: ${id.module}Router(deps.${id.module})`, {
          integrationPoint: 'api-router',
        }),
        f(GENERATE_INTEGRATION_POINTS['api-composition-root'], 'composition', 'insert', `${id.module}: { … } in compose(), binding each member of ${id.type}Deps the generator knows (repository → createDrizzle${id.type}Repository(platform.db))`, {
          integrationPoint: 'api-composition-root',
        }),
        f(`${m}/test/router.test.ts`, 'test', 'create', 'API test skeleton through the app (it.todo)'),
      ];
  }
}

/** Planned paths that collide, after case folding, with an existing path spelled differently (refuse the plan). */
export function caseCollisions(planned: readonly string[], existing: readonly string[]): string[] {
  const byFold = new Map<string, string[]>();
  for (const e of existing) {
    // Compare every ancestor directory too: `packages/modules/Booking/x.ts` collides with `packages/modules/booking/…`.
    const segs = e.split('/');
    for (let i = 1; i <= segs.length; i++) {
      const prefix = segs.slice(0, i).join('/');
      const k = foldPath(prefix);
      const list = byFold.get(k) ?? [];
      if (!list.includes(prefix)) list.push(prefix);
      byFold.set(k, list);
    }
  }
  return planned.filter((p) => {
    const segs = p.split('/');
    for (let i = 1; i <= segs.length; i++) {
      const prefix = segs.slice(0, i).join('/');
      if ((byFold.get(foldPath(prefix)) ?? []).some((e) => e !== prefix)) return true;
    }
    return false;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Preconditions and diagnostics
// ---------------------------------------------------------------------------------------------------------------

/**
 * Preconditions, checked on the disk before planning (in this order). An unmet error precondition refuses the plan
 * with nothing written; `schema-present` only warns (§24.2: "schemaの有無を検査し、不足なら明示診断").
 */
export const GENERATE_PRECONDITIONS = {
  'no-unfinished-journal': { kinds: GENERATE_KINDS, severity: 'error', ruleId: 'kata/recovery-pending', meaning: 'no unfinished journal under .studio/txn/ (ADR-024); otherwise status recovery-pending' },
  'starter-layout': { kinds: GENERATE_KINDS, severity: 'error', ruleId: 'kata/generate/starter-layout-missing', meaning: `architecture/rules.json has version ${GENERATE_RULES_VERSION}, and packages/shared/result.ts and packages/shared/domain-kit.ts exist` },
  'module-new-or-generated': { kinds: ['domain'], severity: 'error', ruleId: 'kata/generate/module-exists', meaning: 'packages/modules/<module>/ does not exist, or its domain/<module>.ts does (a re-run). A module built another way is not regenerated' },
  'domain-present': { kinds: ['use-case', 'repository', 'router'], severity: 'error', ruleId: 'kata/generate/domain-missing', meaning: 'packages/modules/<module>/domain/ holds at least one code file' },
  'use-case-present': { kinds: ['router'], severity: 'error', ruleId: 'kata/generate/use-case-missing', meaning: 'at least one application/<action>-<module>.ts exports <action><Module>; the router routes exactly those' },
  'access-specified': { kinds: ['router'], severity: 'error', ruleId: 'kata/generate/access-unspecified', meaning: '--access public|authenticated was given; an unknown access requirement stops the plan (§24.2 安全側で停止)' },
  'anchors-recognized': { kinds: ['use-case', 'repository', 'router'], severity: 'error', ruleId: 'kata/generate/anchor-not-found', meaning: 'every insert target has its anchor: ports.ts `export interface <Module>Deps`, router.ts `interface AppDeps` and the object literal of `t.router` in createAppRouter, composition.ts the object literal returned by compose()' },
  'schema-present': { kinds: ['repository'], severity: 'warning', ruleId: 'kata/generate/schema-missing', meaning: 'adapters/schema.ts declares at least one table; without it the Drizzle adapter is generated without tables and no migration is made (tables go through the existing migration path)' },
} as const satisfies Record<string, { kinds: readonly GenerateKind[]; severity: 'error' | 'warning'; ruleId: string; meaning: string }>;
export type GeneratePreconditionId = keyof typeof GENERATE_PRECONDITIONS;
export const GENERATE_PRECONDITION_IDS = Object.keys(GENERATE_PRECONDITIONS) as [GeneratePreconditionId, ...GeneratePreconditionId[]];

/** Precondition IDs that apply to a kind, in check order. */
export const preconditionsFor = (kind: GenerateKind): GeneratePreconditionId[] =>
  GENERATE_PRECONDITION_IDS.filter((p) => (GENERATE_PRECONDITIONS[p].kinds as readonly GenerateKind[]).includes(kind));

/**
 * Diagnostic rule IDs of `kata generate` and the status each error leads to. `drift`, `use-case-not-routed`,
 * `composition-not-wired`, `auth-not-installed` and `schema-missing` are warnings/info and do not change the status.
 */
export const GENERATE_RULES = {
  'kata/generate/invalid-name': 'invalid-input',
  'kata/generate/reserved-name': 'invalid-input',
  'kata/generate/case-collision': 'invalid-input',
  'kata/generate/access-unspecified': 'invalid-input',
  'kata/generate/starter-layout-missing': 'incompatible',
  'kata/generate/module-exists': 'incompatible',
  'kata/generate/domain-missing': 'incompatible',
  'kata/generate/use-case-missing': 'incompatible',
  'kata/generate/anchor-not-found': 'incompatible',
  'kata/generate/symlink': 'invalid-input',
  'kata/recovery-pending': 'recovery-pending',
  'kata/generate/drift': null,
  'kata/generate/schema-missing': null,
  'kata/generate/use-case-not-routed': null,
  'kata/generate/composition-not-wired': null,
  'kata/generate/auth-not-installed': null,
  'kata/generate/skeleton': null,
} as const;

/** Rule ID for a refused name. */
export function nameRuleId(problem: GenerateNameProblem): keyof typeof GENERATE_RULES {
  if (problem === 'reserved') return 'kata/generate/reserved-name';
  if (problem === 'case-collision') return 'kata/generate/case-collision';
  return 'kata/generate/invalid-name';
}

// ---------------------------------------------------------------------------------------------------------------
// `--json` payload
// ---------------------------------------------------------------------------------------------------------------

/**
 * State of each planned file after comparing the template output with the disk.
 * - planned-create / planned-modify: a change is planned (listed in `changes` with hashes).
 * - unchanged: the file already has exactly the template output (or the inserted declarations); no-op.
 * - drifted: the file exists with other content where the template would create it, or an inserted declaration of
 *   the same name differs. It is kept as is and reported (`kata/generate/drift`), never overwritten.
 * - not-applicable: the entry's condition is false (e.g. `module-wired` before the router exists).
 */
export const GENERATE_FILE_STATES = ['planned-create', 'planned-modify', 'unchanged', 'drifted', 'not-applicable'] as const;

const NameSchema = z.string().min(GENERATE_NAME_MIN).max(GENERATE_NAME_MAX).regex(GENERATE_NAME_PATTERN);
const IdentifierSchema = z.string().min(1).max(80).regex(/^[A-Za-z][A-Za-z0-9]*$/);

export const GenerateFileSchema = z.strictObject({
  path: ProjectTargetPathSchema,
  layer: z.enum(GENERATED_LAYERS),
  mode: z.enum(GENERATE_WRITE_MODES),
  integrationPoint: z.enum(Object.keys(GENERATE_INTEGRATION_POINTS) as [GenerateIntegrationPoint, ...GenerateIntegrationPoint[]]).nullable(),
  condition: z.enum(GENERATE_FILE_CONDITIONS),
  state: z.enum(GENERATE_FILE_STATES),
});

export const GenerateDataSchema = z
  .strictObject({
    kind: z.enum(GENERATE_KINDS),
    target: z.strictObject({ module: NameSchema, action: NameSchema.nullable() }),
    identifiers: z.strictObject({
      module: IdentifierSchema,
      type: IdentifierSchema,
      useCaseFile: z.string().max(GENERATE_NAME_MAX * 2 + 1).regex(GENERATE_NAME_PATTERN).nullable(),
      useCaseFunction: IdentifierSchema.nullable(),
    }),
    options: z.strictObject({ access: z.enum(['public', 'authenticated']).nullable() }),
    templateVersion: z.literal(GENERATE_TEMPLATE_VERSION),
    rulesVersion: z.literal(GENERATE_RULES_VERSION),
    skeleton: z.literal(true).meta({ description: 'generated code is a skeleton (TODO, it.todo); never a finished feature' }),
    preconditions: z.array(z.strictObject({ id: z.enum(GENERATE_PRECONDITION_IDS), satisfied: z.boolean() })).max(GENERATE_PRECONDITION_IDS.length),
    files: z.array(GenerateFileSchema).max(16),
    /** Use-cases found on disk that the router does not route (router kind; a router file is never regenerated). */
    unroutedUseCases: z.array(z.string().max(80).regex(MULTI_LINE_PATTERN)).max(200),
  })
  .superRefine((d, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    if ((d.kind === 'use-case') !== (d.target.action !== null)) issue(['target', 'action'], 'only use-case has an action');
    const expected = generateIdentifiers({ kind: d.kind, module: d.target.module, action: d.target.action });
    for (const k of ['module', 'type', 'useCaseFile', 'useCaseFunction'] as const)
      if (d.identifiers[k] !== expected[k]) issue(['identifiers', k], `identifier differs from the naming rule (expected ${String(expected[k])})`);
    if ((d.kind === 'router') !== (d.options.access !== null)) issue(['options', 'access'], 'a router plan has an access choice; other kinds have none');
    const plan = generateFilePlan({ kind: d.kind, module: d.target.module, action: d.target.action });
    const planned = plan.map((p) => `${p.path}|${p.layer}|${p.mode}|${p.integrationPoint}|${p.condition}`);
    const reported = d.files.map((p) => `${p.path}|${p.layer}|${p.mode}|${p.integrationPoint}|${p.condition}`);
    if (planned.join('\n') !== reported.join('\n')) issue(['files'], `files differ from the ${GENERATE_TEMPLATE_VERSION} path table of ${d.kind}`);
    const want = preconditionsFor(d.kind);
    if (d.preconditions.map((p) => p.id).join(',') !== want.join(',')) issue(['preconditions'], `preconditions of ${d.kind} are ${want.join(', ')}`);
    d.files.forEach((f, i) => {
      if (f.condition === 'always' && f.state === 'not-applicable') issue(['files', i, 'state'], 'an unconditional file is always applicable');
      if (f.mode === 'insert' && f.state === 'planned-create') issue(['files', i, 'state'], 'an insert target must already exist');
      if (f.mode === 'create' && f.state === 'planned-modify') issue(['files', i, 'state'], 'a whole-file target is never modified (drift instead)');
    });
    if (d.kind !== 'router' && d.unroutedUseCases.length > 0) issue(['unroutedUseCases'], 'router only');
  });
export type GenerateData = z.infer<typeof GenerateDataSchema>;

/**
 * `kata generate --json` output: the common output (ADR-023) whose `data` is {@link GenerateDataSchema}, with the
 * cross-checks between the file states, `changes`, the diagnostics and the status:
 * - every planned-create/modify file has exactly one change of that action, and no other change exists;
 * - unchanged and drifted files have no change; each drifted file has a `kata/generate/drift` warning on its path;
 * - no planned change (only unchanged/drifted/not-applicable) and no error → `already-applied` (re-run no-op);
 * - a plan with changes → `planned` (dry-run) or `ok`/`conflict`/`busy`/`verification-failed`/`recovery-required`;
 * - every output reports the skeleton notice (`kata/generate/skeleton`, info) once the plan exists.
 * Outputs refused before a plan exists (invalid-input, incompatible, recovery-pending) may omit `data`.
 */
export const GenerateOutputSchema = CommandOutputSchema.superRefine((o, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  if (o.command !== 'generate') issue(['command'], 'not a generate output');
  for (const [i, dg] of o.diagnostics.entries())
    if (dg.ruleId.startsWith('kata/generate/') && !(dg.ruleId in GENERATE_RULES)) issue(['diagnostics', i, 'ruleId'], 'unknown kata/generate rule');
  const refused = ['invalid-input', 'incompatible', 'recovery-pending', 'internal-error'].includes(o.status);
  if (o.data === undefined) {
    if (!refused) issue(['data'], 'a generate output with a plan carries data');
    return;
  }
  const parsed = GenerateDataSchema.safeParse(o.data);
  if (!parsed.success) {
    for (const i of parsed.error.issues) issue(['data', ...i.path.map((p) => (typeof p === 'symbol' ? String(p) : p))], i.message);
    return;
  }
  const d = parsed.data;
  const changes = o.changes ?? [];
  const changeByPath = new Map(changes.map((c) => [c.path, c]));
  if (changeByPath.size !== changes.length) issue(['changes'], 'one change per path');
  let plannedCount = 0;
  d.files.forEach((f, i) => {
    const c = changeByPath.get(f.path);
    if (f.state === 'planned-create' || f.state === 'planned-modify') {
      plannedCount++;
      const action = f.state === 'planned-create' ? 'create' : 'modify';
      if (!c || c.action !== action) issue(['data', 'files', i, 'state'], `a ${f.state} file has a ${action} change`);
    } else if (c) issue(['changes'], `${f.state} file has no change`);
    if (f.state === 'drifted' && !o.diagnostics.some((dg) => dg.ruleId === 'kata/generate/drift' && dg.sourcePath === f.path))
      issue(['diagnostics'], 'each drifted file is reported with kata/generate/drift on its path');
  });
  for (const c of changes) if (!d.files.some((f) => f.path === c.path)) issue(['changes'], 'a change outside the path table');
  if (changes.some((c) => c.action === 'delete')) issue(['changes'], 'kata generate never deletes');
  if (plannedCount === 0 && !refused && o.status !== 'already-applied') issue(['status'], 'nothing to write is a no-op: already-applied');
  if (plannedCount > 0 && o.status === 'already-applied') issue(['status'], 'already-applied plans no change');
  if (!o.diagnostics.some((dg) => dg.ruleId === 'kata/generate/skeleton' && dg.severity === 'info'))
    issue(['diagnostics'], 'the skeleton notice (kata/generate/skeleton) is reported');
});
export type GenerateOutput = z.infer<typeof GenerateOutputSchema>;
