// Official module manifest (ADR-023, design §22.3, §29.5). One `manifest.json` per module directory in
// packages/module-registry/<name>/. The registry ships inside the kata CLI and is verified by sha256 (registry.ts);
// a manifest never names a URL, a shell command or a hook, and it can hold a secret's *name* only (ADR-025).
//
// The Zod schema below is the normative contract. packages/module-registry/schema/manifest.schema.json is generated
// from it (scripts/generate-json-schema.ts) and a test keeps the two identical. The JSON Schema carries the
// structural rules; the cross-field rules (superRefine: duplicates, case-folded collisions, layer/path agreement,
// requires/conflicts overlap, NFC and forbidden locations) are Zod-only and listed in MANIFEST_CROSS_FIELD_RULES.
import { z } from 'zod';
import {
  KebabIdSchema,
  NpmNameSchema,
  Pep440Schema,
  PypiNameSchema,
  SecretNameSchema,
  SemverSchema,
  Sha256Schema,
  SingleLineTextSchema,
  VersionRangeSchema,
  duplicates,
} from './common.ts';
import { foldPath, ModuleSourcePathSchema, ProjectTargetPathSchema } from './paths.ts';

export const MANIFEST_SCHEMA_VERSION = 1;

/** Capabilities the initial template (core) provides; a module may require them without adding anything (§22.3). */
export const CORE_CAPABILITIES = ['core', 'database'] as const;

/** Names a module may not take: they are core capabilities or would read as the tool itself. */
export const RESERVED_MODULE_NAMES = ['core', 'database', 'kata', 'studio', 'katastudio', 'registry', 'shared', 'platform'];

/**
 * Element kinds of a placed file (ADR-041). Inside `packages/modules/<context>/` a file is one of the module layers;
 * outside it, one of the application-wide kinds. Every file is classified so that the Analyzer and the architecture
 * rules (`architecture-rules@1`) know what was placed without guessing from names.
 */
export const MODULE_LAYERS = ['domain', 'application', 'adapter', 'router', 'contracts', 'public-index', 'test'] as const;
export const APP_LAYERS = ['web', 'python', 'config', 'docs', 'test'] as const;
export const LAYERS = [...new Set([...MODULE_LAYERS, ...APP_LAYERS])] as [string, ...string[]];

/**
 * Integration points (§22.3: typed registration files or limited AST edits, no free-form string replacement). The
 * target file is fixed by the core template, not by the manifest, so a manifest cannot point an "integration" at
 * an arbitrary file. The edit operation itself is the engine's (E32-03): it inserts the payload before an anchor
 * that the core template defines and records the edit in the lock (`integrationEdits`).
 */
export const INTEGRATION_POINTS = {
  'api-composition-root': 'apps/api/src/composition.ts',
  'api-router': 'apps/api/src/router.ts',
  'api-bindings': 'apps/api/src/bindings.ts',
  'database-schema-index': 'apps/api/src/db-schema.ts',
  'wrangler-config': 'wrangler.jsonc',
} as const satisfies Record<string, string>;
export type IntegrationPointId = keyof typeof INTEGRATION_POINTS;
export const INTEGRATION_POINT_IDS = Object.keys(INTEGRATION_POINTS) as [IntegrationPointId, ...IntegrationPointId[]];

/** Checks a module asks `kata check` to run after it is added (names of the unified check entry, §22.2). */
export const CHECK_IDS = ['typecheck', 'lint', 'test', 'build', 'db:verify', 'architecture:check'] as const;

/** What a module declares it stores (§29.5). `credentials` and IDE/conversation data are never a kind. */
export const PERSISTENCE_KINDS = [
  'source', // the placed code itself (in Git)
  'local-d1', // rows in the local development database
  'local-r2', // objects in the local R2 equivalent and their metadata
  'artifact', // explicitly listed build/compute artifacts (e.g. a small model), never caches or venvs
  'dev-jobs', // local development jobs (queue)
] as const;

export const ManifestFileSchema = z
  .strictObject({
    source: ModuleSourcePathSchema('templates'),
    target: ProjectTargetPathSchema,
    sha256: Sha256Schema,
    module: KebabIdSchema.nullable().meta({
      description: 'context directory under packages/modules/ (ADR-041), or null for an application-wide file',
    }),
    layer: z.enum(LAYERS),
  })
  .meta({ description: 'a template file the module places; the module owns it after placement' });

export const IntegrationPointUseSchema = z.strictObject({
  point: z.enum(INTEGRATION_POINT_IDS),
  source: ModuleSourcePathSchema('integration'),
  sha256: Sha256Schema,
});

export const MigrationSchema = z.discriminatedUnion('required', [
  z.strictObject({ required: z.literal(false) }),
  z.strictObject({ required: z.literal(true), engine: z.literal('drizzle-kit') }),
]);

export const DependenciesSchema = z.strictObject({
  npm: z
    .record(NpmNameSchema, SemverSchema)
    .meta({ description: 'npm packages, exact versions only (ADR-031 allowlist; no ranges)' }),
  pypi: z.record(PypiNameSchema, Pep440Schema).meta({ description: 'PyPI packages, exact versions only' }),
});

export const RequiredSecretSchema = z
  .strictObject({
    name: SecretNameSchema,
    purpose: SingleLineTextSchema,
    required: z.boolean().meta({ description: 'false: the module works locally without it (e.g. a mock)' }),
  })
  .meta({ description: 'a secret the user sets through a protected path; the manifest holds the name only (ADR-025)' });

export const ExternalCapabilitySchema = z
  .strictObject({
    id: KebabIdSchema,
    summary: SingleLineTextSchema,
    required: z.boolean(),
  })
  .meta({
    description:
      'an external account or resource the user configures themselves; kata never creates it, connects to it or pays for it (ADR-025)',
  });

export const PersistenceSchema = z.strictObject({
  kind: z.enum(PERSISTENCE_KINDS),
  summary: SingleLineTextSchema,
});

const CapabilityListSchema = z.array(KebabIdSchema).max(32);

export const ModuleManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(MANIFEST_SCHEMA_VERSION),
    name: KebabIdSchema.max(39),
    version: SemverSchema,
    license: z.literal('MIT').meta({ description: 'official modules are MIT (LICENSING.md)' }),
    summary: SingleLineTextSchema,
    coreCompatibility: VersionRangeSchema,
    requires: CapabilityListSchema,
    provides: CapabilityListSchema.min(1),
    conflicts: CapabilityListSchema,
    dependencies: DependenciesSchema,
    files: z.array(ManifestFileSchema).max(500),
    integrationPoints: z.array(IntegrationPointUseSchema).max(32),
    migration: MigrationSchema,
    skills: z
      .array(KebabIdSchema)
      .max(32)
      .meta({ description: 'Skills this module relies on; they ship with the starter, kata add never writes .claude/' }),
    requiredSecrets: z.array(RequiredSecretSchema).max(32),
    externalCapabilities: z.array(ExternalCapabilitySchema).max(32),
    checks: z.array(z.enum(CHECK_IDS)).min(1),
    persistence: z.array(PersistenceSchema).min(1).max(16),
  })
  .superRefine((m, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    if (RESERVED_MODULE_NAMES.includes(m.name)) issue(['name'], `reserved module name: ${m.name}`);
    duplicates(m.requires, (i) => issue(['requires', i], 'duplicate capability'));
    duplicates(m.provides, (i) => issue(['provides', i], 'duplicate capability'));
    duplicates(m.conflicts, (i) => issue(['conflicts', i], 'duplicate capability'));
    duplicates(m.skills, (i) => issue(['skills', i], 'duplicate skill'));
    duplicates(m.checks, (i) => issue(['checks', i], 'duplicate check'));
    duplicates(m.requiredSecrets.map((s) => s.name), (i) => issue(['requiredSecrets', i, 'name'], 'duplicate secret name'));
    duplicates(m.externalCapabilities.map((c) => c.id), (i) => issue(['externalCapabilities', i, 'id'], 'duplicate id'));
    duplicates(m.persistence.map((p) => p.kind), (i) => issue(['persistence', i, 'kind'], 'duplicate kind'));
    duplicates(m.integrationPoints.map((p) => p.point), (i) => issue(['integrationPoints', i, 'point'], 'duplicate integration point'));
    for (const [i, c] of m.provides.entries()) {
      if ((CORE_CAPABILITIES as readonly string[]).includes(c)) issue(['provides', i], `core capability cannot be provided by a module: ${c}`);
      if (m.requires.includes(c)) issue(['provides', i], `a module cannot require what it provides: ${c}`);
      if (m.conflicts.includes(c)) issue(['provides', i], `a module cannot conflict with what it provides: ${c}`);
    }
    for (const [i, c] of m.conflicts.entries())
      if (m.requires.includes(c)) issue(['conflicts', i], `a capability cannot be both required and conflicting: ${c}`);
    // Two targets that differ only by case or Unicode normalization are the same file on APFS/NTFS.
    duplicates(m.files.map((f) => foldPath(f.target)), (i) => issue(['files', i, 'target'], 'duplicate target (case-insensitive)'));
    duplicates(m.files.map((f) => f.source), (i) => issue(['files', i, 'source'], 'duplicate source'));
    const pointTargets = new Set<string>(Object.values(INTEGRATION_POINTS).map(foldPath));
    for (const [i, f] of m.files.entries()) {
      if (pointTargets.has(foldPath(f.target)))
        issue(['files', i, 'target'], 'an integration point file is edited through integrationPoints, not replaced');
      const inModules = /^packages\/modules\/([^/]+)\//.exec(f.target);
      if (f.module === null) {
        if (inModules) issue(['files', i, 'module'], `file under packages/modules/${inModules[1]}/ must name its module`);
        else if (!(APP_LAYERS as readonly string[]).includes(f.layer)) issue(['files', i, 'layer'], `layer ${f.layer} is only valid inside packages/modules/<context>/`);
      } else {
        if (!f.target.startsWith(`packages/modules/${f.module}/`)) issue(['files', i, 'target'], `target must be under packages/modules/${f.module}/`);
        if (!(MODULE_LAYERS as readonly string[]).includes(f.layer)) issue(['files', i, 'layer'], `layer ${f.layer} is not a module layer`);
      }
    }
    const hasDbSchema = m.integrationPoints.some((p) => p.point === 'database-schema-index');
    if (hasDbSchema && !m.migration.required) issue(['migration'], 'a module that adds tables (database-schema-index) must declare a migration');
    if (m.migration.required && !m.checks.includes('db:verify')) issue(['checks'], 'a module with a migration must run db:verify');
  })
  .meta({ title: 'KataStudio official module manifest', description: 'ADR-023; schemaVersion 1' });

export type ModuleManifest = z.infer<typeof ModuleManifestSchema>;

/** The rules the generated JSON Schema cannot express; a JSON-Schema-only validator does not enforce them. */
export const MANIFEST_CROSS_FIELD_RULES = [
  'path rules beyond the pattern: NFC, no ./.. or empty segments, no Windows reserved names, no trailing dot/space, no secret files, no forbidden locations (compared case-folded)',
  'no duplicates in capability, skill, check, secret, external capability, persistence and integration point lists',
  'file targets are unique case-insensitively; file sources are unique',
  'a module neither provides a core capability nor provides/requires/conflicts the same capability',
  'files do not replace an integration point target',
  'files under packages/modules/<context>/ name that context and use a module layer; other files use an application layer',
  'a module using database-schema-index declares a migration, and a migration requires the db:verify check',
  'the module name is not reserved',
] as const;
