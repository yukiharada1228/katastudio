// Module lock `.studio/modules.lock.json` (ADR-023, design §22.3). The lock is the record of *what was installed
// and how*, not the source of truth for the code (the code is). It carries what the P1 3-way update needs to
// regenerate the base (docs/spikes/E32-12.md §9.3, measured: without `inputs` the regenerated base does not match;
// shared files need edit-level records). It never holds a secret, a secret's value, a database row or file content:
// every object is strict, values are hashes, names and short options.
import { z } from 'zod';
import {
  GitCommitSchema,
  KebabIdSchema,
  NpmNameSchema,
  Pep440Schema,
  PypiNameSchema,
  SemverSchema,
  Sha256Schema,
  SINGLE_LINE_PATTERN,
  UtcTimestampSchema,
  duplicates,
} from './common.ts';
import { INTEGRATION_POINT_IDS, INTEGRATION_POINTS } from './manifest.ts';
import { foldPath, ProjectPathSchema } from './paths.ts';

export const LOCK_SCHEMA_VERSION = 1;
export const LOCK_PATH = '.studio/modules.lock.json';

/**
 * Keys that look like they name a credential. A module's options (`inputs`) are replayed to regenerate the base, so
 * they are stored; a secret must instead be a `requiredSecrets` name set through a protected path (ADR-025). This is
 * a guard against a module author's mistake, not a detector of secret values.
 */
export const SECRET_LIKE_KEY = /(secret|token|passw(or)?d|api[-_]?key|private[-_]?key|credential|session[-_]?key|cookie)/i;

/** One option the user chose when adding the module (e.g. `provider: "google"`). Short scalars only. */
export const InputValueSchema = z.union([
  z.string().max(256).regex(SINGLE_LINE_PATTERN),
  z.number().finite(),
  z.boolean(),
]);

export const InputsSchema = z
  .record(z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/), InputValueSchema)
  .superRefine((inputs, ctx) => {
    for (const key of Object.keys(inputs))
      if (SECRET_LIKE_KEY.test(key))
        ctx.addIssue({ code: 'custom', path: [key], message: 'input key looks like a credential; secrets are never stored in the lock (ADR-025)' });
  })
  .meta({ description: 'options chosen at install time (no secrets), replayed to regenerate the 3-way base' });

export const LockFileSchema = z.strictObject({
  path: ProjectPathSchema,
  ownership: z.enum(['module', 'shared']).meta({ description: 'module: placed and owned by the module; shared: edited by several modules' }),
  sha256: Sha256Schema.meta({ description: 'postimage hash at install time' }),
});

/** A structured edit of a shared file (E32-12 §9.3: 3-way per edit, not per file, for shared files). */
export const IntegrationEditSchema = z.strictObject({
  point: z.enum(INTEGRATION_POINT_IDS),
  path: ProjectPathSchema,
  op: z.literal('insert-before-anchor'),
  anchor: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/).meta({ description: 'anchor ID the core template defines at the point' }),
  payloadSha256: Sha256Schema,
  seq: z.int().min(0).meta({ description: 'order of this edit among all edits of the same file' }),
});

export const LockMigrationSchema = z.strictObject({
  engine: z.literal('drizzle-kit'),
  tag: z.string().regex(/^[0-9]{4}_[a-z0-9_]{1,96}$/).meta({ description: 'migration name (drizzle-kit tag), e.g. 0003_auth_tables' }),
  sha256: Sha256Schema.meta({ description: 'hash of the SQL file as applied' }),
});

export const ResolvedRequirementSchema = z.strictObject({
  capability: KebabIdSchema,
  providedBy: KebabIdSchema.meta({ description: '"core" for core capabilities, otherwise a module name in this lock' }),
});

export const LockedModuleSchema = z
  .strictObject({
    name: KebabIdSchema.max(39),
    version: SemverSchema,
    manifestSha256: Sha256Schema,
    registry: z.strictObject({
      kind: z.literal('bundled').meta({ description: 'P0: the registry ships inside the kata CLI (ADR-023); no URL' }),
      cliVersion: SemverSchema,
      registryCommit: GitCommitSchema,
    }),
    generator: z.strictObject({ engine: z.string().min(1).max(64).regex(/^[a-z0-9@./-]+$/) }),
    installSeq: z.int().min(0),
    installedAt: UtcTimestampSchema,
    installRevision: GitCommitSchema.nullable().meta({ description: 'HEAD when the module was added; null outside Git' }),
    installedOnDirtyTree: z.boolean().meta({ description: 'true: installRevision does not reproduce the preimage (E32-12 §9.3)' }),
    planDigest: Sha256Schema,
    inputs: InputsSchema,
    files: z.array(LockFileSchema),
    integrationEdits: z.array(IntegrationEditSchema),
    dependencies: z.strictObject({
      npm: z.record(NpmNameSchema, SemverSchema),
      pypi: z.record(PypiNameSchema, Pep440Schema),
    }),
    resolvedRequires: z.array(ResolvedRequirementSchema),
    migrations: z.array(LockMigrationSchema),
  })
  .superRefine((m, ctx) => {
    duplicates(m.files.map((f) => foldPath(f.path)), (i) => ctx.addIssue({ code: 'custom', path: ['files', i, 'path'], message: 'duplicate path (case-insensitive)' }));
    duplicates(m.migrations.map((x) => x.tag), (i) => ctx.addIssue({ code: 'custom', path: ['migrations', i, 'tag'], message: 'duplicate migration' }));
    for (const [i, e] of m.integrationEdits.entries())
      if (e.path !== INTEGRATION_POINTS[e.point]) ctx.addIssue({ code: 'custom', path: ['integrationEdits', i, 'path'], message: `point ${e.point} edits ${INTEGRATION_POINTS[e.point]}` });
  });

export const ModuleLockSchema = z
  .strictObject({
    schemaVersion: z.literal(LOCK_SCHEMA_VERSION),
    coreVersion: SemverSchema,
    modules: z.array(LockedModuleSchema),
  })
  .superRefine((lock, ctx) => {
    // Messages name no value from the lock (a module or provider name could be anything the file holds); the path
    // says which entry is wrong (ADR-025).
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    duplicates(lock.modules.map((m) => m.name), (i) => issue(['modules', i, 'name'], 'module listed twice'));
    duplicates(lock.modules.map((m) => m.installSeq), (i) => issue(['modules', i, 'installSeq'], 'duplicate installSeq'));
    const bySeq = new Map(lock.modules.map((m) => [m.name, m.installSeq]));
    for (const [i, m] of lock.modules.entries())
      for (const [j, r] of m.resolvedRequires.entries()) {
        if (r.providedBy === 'core') continue;
        const seq = bySeq.get(r.providedBy);
        if (seq === undefined) issue(['modules', i, 'resolvedRequires', j, 'providedBy'], 'provider is not in the lock');
        else if (seq >= m.installSeq) issue(['modules', i, 'resolvedRequires', j, 'providedBy'], 'provider was installed after the module that requires it');
      }
    // The same shared-file edit sequence number twice makes the edit order (needed to replay the base) ambiguous.
    duplicates(
      lock.modules.flatMap((m) => m.integrationEdits.map((e) => `${e.path}\u0000${e.seq}`)),
      () => issue(['modules'], 'two integration edits of the same file share a seq'),
    );
  })
  .meta({ title: 'KataStudio module lock', description: 'ADR-023; .studio/modules.lock.json, schemaVersion 1' });

export type ModuleLock = z.infer<typeof ModuleLockSchema>;
