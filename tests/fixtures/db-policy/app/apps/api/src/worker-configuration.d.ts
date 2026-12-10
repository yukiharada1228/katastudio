// Declarations are out of the db policy's scope (ADR-019 D-1): configs.dbPolicy never lints *.d.ts.
import type { D1Database } from '@cloudflare/workers-types';

declare const binding: D1Database;
export type Prepared = ReturnType<typeof binding.prepare>;
