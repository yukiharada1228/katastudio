import type { createD1Connection } from "./d1-connection";

/** The Drizzle database that persistence adapters receive. Only the composition root creates it (ADR-041). */
export type Db = ReturnType<typeof createD1Connection>;
