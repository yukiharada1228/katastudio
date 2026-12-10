// E11-02 (ADR-009): the TypeScript client of the optional Python compute service follows the service's contract.
// The starter's compute fixture keeps a copy of packages/starter-python/openapi.json (a generated app has the service
// beside it, not this monorepo) and a client generated from it. Here, from the root and without the starter's
// node_modules: the copy is byte-identical to the service's committed contract, and the generator's --check passes
// against the service's own file, so a change of the Python models fails CI until the copy and the client follow.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const CONTRACT = 'packages/starter-python/openapi.json';
const COPY = 'packages/starter/test/fixtures/compute/services/compute/openapi.json';
const GENERATED = 'packages/starter/test/fixtures/compute/packages/modules/statistics/adapters/compute-http/kata-compute.generated.ts';
const GENERATOR = 'packages/starter/scripts/compute/generate-client.ts';

describe('compute client of the starter fixture follows packages/starter-python/openapi.json', () => {
  it('the fixture copy of openapi.json is byte-identical', () => {
    expect(readFileSync(COPY, 'utf8')).toBe(readFileSync(CONTRACT, 'utf8'));
  });

  it('the generated client is current for the service contract (generator --check)', () => {
    const r = spawnSync(process.execPath, [GENERATOR, '--input', CONTRACT, '--output', GENERATED, '--check'], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });
});
