// graph.get (design §9, §10). The graph itself is the GraphEnvelope of @katastudio/graph-contract (E13-01), reused
// as is: its own `status` (complete/partial/failed), `stale` and `verifiedRevision` say how far the result can be
// trusted. This contract adds only whether any result exists yet (UX-05: un-analysed, analysing).
import { GraphEnvelopeSchema } from '@katastudio/graph-contract';
import { z } from 'zod';
import { ProjectIdSchema, RevisionSchema, TimestampSchema } from './common.ts';

/** Views of design §10.1-10.3. */
export const GRAPH_VIEWS = ['architecture', 'data', 'domain'] as const;
export type GraphView = (typeof GRAPH_VIEWS)[number];

export const GraphGetInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  /** Omitted: the latest result. */
  revision: RevisionSchema.optional(),
  view: z.enum(GRAPH_VIEWS),
});

export const GraphGetOutputSchema = z.discriminatedUnion('state', [
  /** No analysis has produced a result for this project (or the requested revision) yet. */
  z.strictObject({ state: z.literal('not_analyzed') }),
  /** The first analysis is running; nothing to show yet. */
  z.strictObject({ state: z.literal('analyzing'), startedAt: TimestampSchema }),
  /**
   * A result exists. `refreshing` is true while a newer analysis runs; the envelope's own `stale` marks a result
   * older than the current source (shown with a stale mark, design §10).
   */
  z.strictObject({ state: z.literal('available'), refreshing: z.boolean(), envelope: GraphEnvelopeSchema }),
]);
export type GraphGetOutput = z.infer<typeof GraphGetOutputSchema>;
