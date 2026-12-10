// JSON Schema rendering of the manifest contract. The Zod schema (manifest.ts) is normative; the JSON Schema is
// generated from it for editors and other tools, and test/json-schema.test.ts fails when the committed file
// (packages/module-registry/schema/manifest.schema.json) differs from this output.
import { z } from 'zod';
import { MANIFEST_CROSS_FIELD_RULES, ModuleManifestSchema } from './manifest.ts';

export const MANIFEST_SCHEMA_ID = 'https://katastudio.invalid/schemas/module-manifest/1.json';

export function manifestJsonSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(ModuleManifestSchema, { target: 'draft-2020-12', unrepresentable: 'throw' }) as Record<string, unknown>;
  const { $schema, ...rest } = generated;
  return {
    $schema,
    $id: MANIFEST_SCHEMA_ID,
    $comment: `Generated from packages/cli/src/contracts/manifest.ts by \`npm run generate:schema -w @katastudio/cli\`; do not edit. Zod-only rules: ${MANIFEST_CROSS_FIELD_RULES.join('; ')}.`,
    ...rest,
  };
}

/** The exact file content: 2-space indentation and a trailing newline. */
export function renderManifestJsonSchema(): string {
  return `${JSON.stringify(manifestJsonSchema(), null, 2)}\n`;
}
