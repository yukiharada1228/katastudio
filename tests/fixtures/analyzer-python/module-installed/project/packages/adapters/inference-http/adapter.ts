// HTTP adapter of the compute service (fixture). The analyzer reads the generated client (schema.d.ts), not this
// file: the URL below is a string, and a string is never turned into an edge.
import type { paths } from './schema.d.ts';

type SummaryBody = paths['/v1/summary']['post'];

export async function summarize(values: number[]): Promise<unknown> {
  const res = await fetch('http://127.0.0.1:8000/v1/summary', { method: 'POST', body: JSON.stringify({ values }) });
  return res.json() as Promise<SummaryBody>;
}

export const unusedRoute = '/v1/not-in-the-contract';
