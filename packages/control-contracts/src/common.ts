// Shared field schemas of the management API contract. Patterns are reused from the domain packages
// (@katastudio/control-domain, @katastudio/graph-contract) rather than redefined, so the contract cannot drift from
// the rules the use-cases enforce.
import { IDEMPOTENCY_KEY_PATTERN, WORKSPACE_ID_PATTERN } from '@katastudio/control-domain';
import { RevisionSchema as GraphRevisionSchema } from '@katastudio/graph-contract';
import { z } from 'zod';

/**
 * Local edition (ADR-050): one project has exactly one local dev environment ("workspace", E04-01), and the
 * workspace ID is the project ID. So a project ID follows the domain's workspace ID pattern.
 */
export const PROJECT_ID_PATTERN = WORKSPACE_ID_PATTERN;
export const ProjectIdSchema = z.string().regex(PROJECT_ID_PATTERN);

export const IdempotencyKeySchema = z.string().regex(IDEMPOTENCY_KEY_PATTERN);

/** Monotonic per project/workspace (E04-01). */
export const GenerationSchema = z.int().min(0).max(Number.MAX_SAFE_INTEGER);

/** UTC epoch milliseconds (the domain's `Instant`). Display formatting is the UI's job (design §9). */
export const TimestampSchema = z.int().min(0).max(Number.MAX_SAFE_INTEGER);

/** A source revision (`sha256:<64 hex>`), as in the graph contract (E13-01). */
export const RevisionSchema = GraphRevisionSchema;

/** Opaque pagination cursor. */
export const CursorSchema = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/);

/** Opaque server-generated IDs (jobs, approvals, requests). */
export const OpaqueIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

// No C0/C1 control characters, no bidi overrides (display spoofing), no line breaks.
// eslint-disable-next-line no-control-regex
const SINGLE_LINE = /^[^\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]*$/;
// Same, but line feeds are allowed.
// eslint-disable-next-line no-control-regex
const MULTI_LINE = /^[^\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]*$/;

/** A user-chosen project name: 1 to 100 characters on one line, not only white space. */
export const ProjectNameSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(SINGLE_LINE)
  .refine((s) => s.trim().length > 0, { message: 'name must not be blank' });

/** The initial idea typed by the user (design §9 `initial_idea`). Free text, up to 4000 characters. */
export const IdeaSchema = z.string().max(4000).regex(MULTI_LINE);

/** Short single-line text the server produces for display (titles, labels). */
export const DisplayTextSchema = z.string().min(1).max(200).regex(SINGLE_LINE);
