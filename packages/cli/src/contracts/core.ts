// The record `kata init` leaves in a new project (E32-06, ADR-021, ADR-023): which core template it was made from.
// `.studio/core.json` names the template version and hashes; `.studio/modules.lock.json` gets `coreVersion` and no
// modules. Neither holds file content, a path outside the project, a time or a secret, so the same template and
// project name always give the same bytes (the plan's postimage hashes are reproducible).
import { z } from 'zod';
import { NpmNameSchema, SemverSchema, Sha256Schema } from './common.ts';
import { ProjectPathSchema } from './paths.ts';

export const CORE_RECORD_SCHEMA_VERSION = 1;
export const CORE_RECORD_PATH = '.studio/core.json';

/** Project names kata init writes into package.json and wrangler.jsonc: lower-case ASCII kebab, at most 63 characters. */
export const PROJECT_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ProjectNameSchema = z.string().min(1).max(63).regex(PROJECT_NAME_PATTERN);

export const CoreRecordSchema = z
  .strictObject({
    schemaVersion: z.literal(CORE_RECORD_SCHEMA_VERSION),
    template: z.strictObject({
      name: z.literal('core'),
      version: SemverSchema,
      treeSha256: Sha256Schema.meta({ description: 'SHA-256 of the sha256sum listing of the template files as shipped (before the project name is applied)' }),
      snapshotSha256: Sha256Schema.meta({ description: 'SHA-256 of core/core-template.json in the kata CLI that placed it' }),
      source: z.strictObject({ package: NpmNameSchema, path: ProjectPathSchema }),
    }),
    cliVersion: SemverSchema.meta({ description: 'version of the kata CLI that placed the template' }),
    projectName: ProjectNameSchema,
  })
  .meta({ title: 'KataStudio core record', description: 'E32-06; .studio/core.json, schemaVersion 1' });

export type CoreRecord = z.infer<typeof CoreRecordSchema>;
