// Writes packages/module-registry/schema/manifest.schema.json from the Zod manifest schema.
// Usage: npm run generate:schema -w @katastudio/cli   (test/json-schema.test.ts checks the file is current)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderManifestJsonSchema } from '../src/contracts/json-schema.ts';

export const MANIFEST_SCHEMA_FILE = fileURLToPath(new URL('../../module-registry/schema/manifest.schema.json', import.meta.url));

if (import.meta.main) {
  writeFileSync(MANIFEST_SCHEMA_FILE, renderManifestJsonSchema());
  console.log(`wrote ${MANIFEST_SCHEMA_FILE}`);
}
