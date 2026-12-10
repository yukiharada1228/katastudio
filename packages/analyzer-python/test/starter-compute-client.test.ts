// E11-02: the client generator chosen for the compute service (packages/starter/scripts/compute/generate-client.ts)
// emits, next to its Zod schemas, the openapi-typescript declaration form this analyzer reads. The starter's compute
// fixture (its copy of the service's openapi.json and the generated client) is recognized and every operation and
// object schema corresponds.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzePython } from '../src/index.ts';
import { REPO_ROOT } from './helpers.ts';

const FIXTURE = join(REPO_ROOT, 'packages', 'starter', 'test', 'fixtures', 'compute');
const CLIENT = 'packages/modules/statistics/adapters/compute-http/kata-compute.generated.ts';

describe('packages/starter compute fixture: generated client against openapi.json', () => {
  it('is recognized, and all operations and object schemas match', () => {
    const r = analyzePython(FIXTURE, { contracts: [{ openapi: 'services/compute/openapi.json', clients: [CLIENT] }] });
    expect(r.diagnostics.filter((d) => d.code.startsWith('contract.') && d.code !== 'contract.gap')).toEqual([]);
    const [report] = r.contracts;
    expect(report?.readable).toBe(true);
    expect(report?.correspondences.map((c) => [c.method, c.pattern, c.status])).toEqual([
      ['GET', '/healthz', 'matched'],
      ['POST', '/v1/summary', 'matched'],
    ]);
    expect(report?.clientOperations.map((o) => o.operationId).sort()).toEqual(['health', 'summarize']);
    const props = (name: string) => report?.clientSchemas.find((s) => s.name === name)?.properties;
    expect(props('SummaryResponse')).toEqual(['count', 'max', 'mean', 'min', 'stdev'].map((n) => ({ name: n, required: true })));
    expect(props('ErrorBody')).toContainEqual({ name: 'details', required: false });
  });
});
