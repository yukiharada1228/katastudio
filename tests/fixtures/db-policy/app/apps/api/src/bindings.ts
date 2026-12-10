import type { D1Database } from '@cloudflare/workers-types';

export interface Bindings {
  readonly DB: D1Database;
}
