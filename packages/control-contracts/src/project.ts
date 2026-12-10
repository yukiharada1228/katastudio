// project.* (design §9). Local edition (ADR-050): a single local user, so there is no owner in the contract and no
// owner scoping (AUTH-02 is deferred; docs/planning/fallback-analysis.md §5). `project.export` (a hosted download)
// is not part of this contract.
import { z } from 'zod';
import { CursorSchema, IdeaSchema, IdempotencyKeySchema, ProjectIdSchema, ProjectNameSchema, TimestampSchema } from './common.ts';

export const TemplateVersionSchema = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/).max(64);

export const INITIALIZATION_STATES = ['pending', 'running', 'ready', 'failed'] as const;
export type InitializationState = (typeof INITIALIZATION_STATES)[number];
/** Why initialization failed. Codes only; tool output stays in the server log. */
export const INITIALIZATION_FAILURES = ['template_copy_failed', 'dependency_install_failed', 'git_init_failed', 'unknown'] as const;

export const InitializationSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('pending') }),
  z.strictObject({ state: z.literal('running') }),
  z.strictObject({ state: z.literal('ready') }),
  z.strictObject({ state: z.literal('failed'), failure: z.enum(INITIALIZATION_FAILURES) }),
]);
export type Initialization = z.infer<typeof InitializationSchema>;

export const ProjectSchema = z.strictObject({
  projectId: ProjectIdSchema,
  name: ProjectNameSchema,
  templateVersion: TemplateVersionSchema,
  initialization: InitializationSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectListInputSchema = z.strictObject({
  cursor: CursorSchema.optional(),
  limit: z.int().min(1).max(100).optional(),
});
export const ProjectListOutputSchema = z.strictObject({
  items: z.array(ProjectSchema).max(100),
  nextCursor: CursorSchema.nullable(),
});

export const ProjectGetInputSchema = z.strictObject({ projectId: ProjectIdSchema });
export const ProjectGetOutputSchema = ProjectSchema;

export const ProjectCreateInputSchema = z.strictObject({
  name: ProjectNameSchema.optional(),
  idea: IdeaSchema.optional(),
  idempotencyKey: IdempotencyKeySchema,
});
export const ProjectCreateOutputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  templateVersion: TemplateVersionSchema,
  initialization: InitializationSchema,
});

export const ProjectRenameInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  name: ProjectNameSchema,
  idempotencyKey: IdempotencyKeySchema,
});
export const ProjectRenameOutputSchema = ProjectSchema;

export const PROJECT_DELETION_STATES = ['deleting', 'deleted'] as const;
export const ProjectDeleteInputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  idempotencyKey: IdempotencyKeySchema,
});
export const ProjectDeleteOutputSchema = z.strictObject({
  projectId: ProjectIdSchema,
  deletion: z.enum(PROJECT_DELETION_STATES),
});
