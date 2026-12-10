// The bundled registry this kata CLI ships with (ADR-023 (1)). `BUNDLED_REGISTRY_INDEX_SHA256` pins the exact bytes
// of registry/index.json; the index in turn pins every manifest and every manifest pins its files. Regenerate with
// `npm run pin:registry -w @katastudio/cli` after changing the registry (test/cli/registry.test.ts checks it).
// There is deliberately no option, environment variable or URL that points the CLI at another registry.
import { fileURLToPath } from 'node:url';
import type { BundledRegistryRef } from './verify.ts';

export const BUNDLED_REGISTRY_INDEX_SHA256 = '5b409f64e7db09addc935a2c992f83114c339bd4dd80dc707b5e469c7429c6f9';

/** packages/cli/registry, from both src/registry/ and dist/registry/. */
export const BUNDLED_REGISTRY_ROOT = fileURLToPath(new URL('../../registry/', import.meta.url));

export const BUNDLED_REGISTRY: BundledRegistryRef = { root: BUNDLED_REGISTRY_ROOT, indexSha256: BUNDLED_REGISTRY_INDEX_SHA256 };
