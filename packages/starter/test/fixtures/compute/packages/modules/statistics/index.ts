// Public entry of the statistics module (ADR-041): only what the outside wires or reads, by name.
// - apps/api/src/router.ts: the router factory;
// - apps/api/src/composition.ts: the adapters it binds to the ports, and the deps type it fills;
// - apps/api/src/db-schema.ts: the table.
export { statisticsRouter } from "./adapters/router";
export { createHttpInference } from "./adapters/compute-http/http-inference";
export { createDrizzleSummaryRepository } from "./adapters/drizzle-summary-repository";
export { statisticsSummaries } from "./adapters/schema";
export type { InferencePort, StatisticsDeps, SummaryRepository } from "./application/ports";
