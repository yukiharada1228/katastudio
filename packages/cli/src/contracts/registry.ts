// Bundled registry index (ADR-023, option A). In P0 the official registry ships inside the kata CLI package; the
// CLI reads only this index and the files next to it, and verifies every manifest and every file by sha256 before
// planning. There is no field for a URL, a remote manifest or a shell hook, so the index cannot point outside the
// package (design §22.3: no arbitrary URL, external manifest or shell hook in P0).
import { z } from 'zod';
import { GitCommitSchema, KebabIdSchema, SemverSchema, Sha256Schema, duplicates } from './common.ts';

export const REGISTRY_INDEX_SCHEMA_VERSION = 1;

export const RegistryEntrySchema = z.strictObject({
  name: KebabIdSchema.max(39),
  version: SemverSchema,
  /** Always `<name>/<version>/manifest.json` relative to the registry root, so the index cannot point elsewhere. */
  manifestPath: z.string().regex(/^[a-z][a-z0-9-]*\/[0-9A-Za-z.-]+\/manifest\.json$/),
  manifestSha256: Sha256Schema,
});

export const RegistryIndexSchema = z
  .strictObject({
    schemaVersion: z.literal(REGISTRY_INDEX_SCHEMA_VERSION),
    registryCommit: GitCommitSchema.meta({ description: 'commit of packages/module-registry the CLI was built from' }),
    modules: z.array(RegistryEntrySchema),
  })
  .superRefine((idx, ctx) => {
    for (const [i, e] of idx.modules.entries())
      if (e.manifestPath !== `${e.name}/${e.version}/manifest.json`)
        ctx.addIssue({ code: 'custom', path: ['modules', i, 'manifestPath'], message: `must be ${e.name}/${e.version}/manifest.json` });
    duplicates(idx.modules.map((e) => `${e.name}@${e.version}`), (i) =>
      ctx.addIssue({ code: 'custom', path: ['modules', i], message: 'module version listed twice' }),
    );
  });

export type RegistryIndex = z.infer<typeof RegistryIndexSchema>;
