// Pins the SHA-256 of registry/index.json in src/registry/pinned.ts (ADR-023: the CLI verifies its bundled
// registry by SHA-256 before every command). Run after changing the bundled registry:
//   npm run pin:registry -w @katastudio/cli            rewrite the pinned digest
//   npm run pin:registry -w @katastudio/cli -- --check  exit 1 when the pinned digest is stale
// It also runs the full self-check, so a registry whose manifests or files do not match is not pinned.
import { readFileSync, writeFileSync } from 'node:fs';
import { sha256 } from '../src/cli/fs-safe.ts';
import { BUNDLED_REGISTRY_ROOT } from '../src/registry/pinned.ts';
import { REGISTRY_INDEX_FILE, verifyBundledRegistry } from '../src/registry/verify.ts';

const pinnedFile = new URL('../src/registry/pinned.ts', import.meta.url);
const digest = sha256(readFileSync(new URL(`../registry/${REGISTRY_INDEX_FILE}`, import.meta.url)));
const source = readFileSync(pinnedFile, 'utf8');
const pattern = /(export const BUNDLED_REGISTRY_INDEX_SHA256 = ')([0-9a-f]{64})(';)/;
const current = pattern.exec(source)?.[2];
if (current === undefined) {
  console.error('pin-registry: BUNDLED_REGISTRY_INDEX_SHA256 not found in src/registry/pinned.ts');
  process.exit(1);
}
const verification = verifyBundledRegistry({ root: BUNDLED_REGISTRY_ROOT, indexSha256: digest });
if (!verification.ok) {
  for (const d of verification.diagnostics) console.error(`pin-registry: ${d.message}`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  if (current !== digest) {
    console.error(`pin-registry: pinned ${current} but registry/${REGISTRY_INDEX_FILE} is ${digest}; run npm run pin:registry -w @katastudio/cli`);
    process.exit(1);
  }
  console.log(`pin-registry: ok (${digest})`);
} else if (current !== digest) {
  writeFileSync(pinnedFile, source.replace(pattern, `$1${digest}$3`));
  console.log(`pin-registry: pinned ${digest}`);
} else console.log(`pin-registry: already pinned (${digest})`);
