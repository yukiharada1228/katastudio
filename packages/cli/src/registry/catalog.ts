// Official modules the design plans (design §22.5). The catalog only names them so that `kata search` can say
// explicitly that a planned module is not available yet; whether a module is available is decided by the verified
// bundled registry alone (a module is available exactly when the registry ships it). Summaries are short English
// renderings of the §22.5 table.
export const MODULE_PRIORITIES = ['P0', 'P1', 'P2'] as const;
export type ModulePriority = (typeof MODULE_PRIORITIES)[number];

export interface CatalogEntry {
  name: string;
  priority: ModulePriority;
  summary: string;
}

export const MODULE_CATALOG: readonly CatalogEntry[] = [
  { name: 'auth', priority: 'P0', summary: 'Better Auth sessions, Drizzle schema, auth adapter, middleware and UI' },
  { name: 'storage', priority: 'P0', summary: 'R2 port and adapter, file metadata, upload and download contract' },
  { name: 'python', priority: 'P0', summary: 'FastAPI service run with uv, OpenAPI/Pydantic types and a TypeScript client port' },
  { name: 'ai', priority: 'P1', summary: 'Inference port, Workers AI or external API adapter, mock, timeout and budget' },
  { name: 'billing', priority: 'P1', summary: 'Stripe adapter, checkout and webhook, Drizzle business data' },
  { name: 'queue', priority: 'P1', summary: 'Cloudflare Queues adapter, job contract, retry and dead-letter queue' },
];
