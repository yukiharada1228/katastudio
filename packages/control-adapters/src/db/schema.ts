// Drizzle schema of the Studio management DB (E26-01, design §9, ADR-016, ADR-050).
//
// The management DB is a local SQLite file on the user's PC, opened by the Studio local server through node:sqlite
// (not D1, not shared with any generated app). This file is the source of truth of the intended structure: the
// versioned SQL under ../../migrations is generated from it with drizzle-kit (npm run db:generate) and applied by
// ./migrator.ts. It is read by drizzle-kit, so it imports only drizzle-orm.
//
// Conventions (design §9):
// - IDs are opaque text chosen by the application (no AUTOINCREMENT, nothing derived from paths or names).
// - Times are UTC epoch milliseconds in INTEGER columns (the domain's `Instant`, read from the Clock port).
// - Money would be integer minor units; no table here holds money (quota and billing are hosted-only, ADR-050).
// - Foreign keys never cascade: deleting a referenced row fails (RESTRICT). Projects are soft-deleted.
// - Authentication tables do not exist: Studio has no login (E05-G02 is deferred, ADR-050).
// - A single TEXT primary key gets an explicit `IS NOT NULL` CHECK: SQLite accepts NULL in a non-INTEGER primary
//   key column, and drizzle-kit 1.0.0-rc.6 emits `text PRIMARY KEY` without NOT NULL even for `.notNull()`
//   (measured in E26-01; test/schema.test.ts keeps the guard).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Must equal WORKSPACE_STATUSES of @katastudio/control-domain (checked by test/schema.test.ts). */
export const WORKSPACE_STATUS_VALUES = ['new', 'provisioning', 'running', 'stopping', 'stopped', 'error', 'deleting', 'deleted'] as const;
/** Must equal FailureReason['code'] of @katastudio/control-domain (checked by test/schema.test.ts). */
export const FAILURE_CODE_VALUES = ['launch_failed', 'exited', 'stop_failed', 'remove_failed'] as const;
export const AUDIT_ACTOR_VALUES = ['user', 'studio'] as const;
export const AUDIT_RESULT_VALUES = ['succeeded', 'failed', 'refused'] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));

/**
 * The project registry (threat model §5, T-10/T-16): Studio opens only the projects it created, and the list of
 * them lives here, outside the project folders. A folder without a row is never opened (no dev server, checks or
 * tests). `root_path` is the absolute, canonical (realpath) folder; it is unique, also among soft-deleted rows, so
 * that a folder once registered cannot silently become a second project.
 */
export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    rootPath: text('root_path').notNull(),
    templateVersion: text('template_version').notNull(),
    templateHash: text('template_hash').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [
    uniqueIndex('projects_root_path_unique').on(t.rootPath),
    index('projects_deleted_at_idx').on(t.deletedAt),
    check('projects_id_check', sql`${t.id} IS NOT NULL AND length(${t.id}) BETWEEN 1 AND 64`),
    check('projects_name_check', sql`length(${t.name}) BETWEEN 1 AND 200`),
    check('projects_root_path_check', sql`substr(${t.rootPath}, 1, 1) = '/' AND length(${t.rootPath}) BETWEEN 2 AND 4096`),
    check('projects_template_hash_check', sql`${t.templateHash} GLOB 'sha256:*' AND length(${t.templateHash}) = 71`),
    check('projects_times_check', sql`${t.createdAt} >= 0 AND ${t.updatedAt} >= ${t.createdAt} AND (${t.deletedAt} IS NULL OR ${t.deletedAt} >= ${t.createdAt})`),
  ],
);

/**
 * The local dev environment of a project (control-domain `WorkspaceState`, E04-01), stored by the
 * WorkspaceRepository adapter (later issue). One row per workspace; `generation` is the domain's generation and
 * `version` the optimistic-concurrency token of `StoredWorkspace`. Variant fields of the state are nullable
 * columns whose presence the CHECKs tie to `status`. At most one workspace per project is not `deleted`.
 */
export const workspaces = sqliteTable(
  'workspaces',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    ownerId: text('owner_id').notNull(),
    status: text('status', { enum: WORKSPACE_STATUS_VALUES }).notNull(),
    generation: integer('generation').notNull(),
    version: integer('version').notNull(),
    launchAttempt: integer('launch_attempt'),
    retryAt: integer('retry_at'),
    runningSince: integer('running_since'),
    failureCode: text('failure_code', { enum: FAILURE_CODE_VALUES }),
    failureAttempts: integer('failure_attempts'),
    failureExitCode: integer('failure_exit_code'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('workspaces_project_active_unique').on(t.projectId).where(sql`status <> 'deleted'`),
    index('workspaces_project_id_idx').on(t.projectId),
    check('workspaces_id_check', sql`${t.id} IS NOT NULL AND length(${t.id}) BETWEEN 1 AND 63`),
    check('workspaces_owner_id_check', sql`length(${t.ownerId}) BETWEEN 1 AND 64`),
    check('workspaces_status_check', sql`${t.status} IN (${inList(WORKSPACE_STATUS_VALUES)})`),
    check('workspaces_generation_check', sql`typeof(${t.generation}) = 'integer' AND ${t.generation} >= 0`),
    check('workspaces_version_check', sql`typeof(${t.version}) = 'integer' AND ${t.version} >= 1`),
    check('workspaces_updated_at_check', sql`${t.updatedAt} >= 0`),
    check('workspaces_provisioning_check', sql`(${t.status} = 'provisioning') = (${t.launchAttempt} IS NOT NULL) AND (${t.launchAttempt} IS NULL OR ${t.launchAttempt} >= 1) AND (${t.retryAt} IS NULL OR ${t.status} = 'provisioning')`),
    check('workspaces_running_check', sql`(${t.status} = 'running') = (${t.runningSince} IS NOT NULL)`),
    check(
      'workspaces_failure_check',
      sql`(${t.status} = 'error') = (${t.failureCode} IS NOT NULL) AND (${t.failureCode} IS NULL OR ${t.failureCode} IN (${inList(FAILURE_CODE_VALUES)})) AND (${t.failureAttempts} IS NULL OR ${t.failureCode} = 'launch_failed') AND (${t.failureExitCode} IS NULL OR ${t.failureCode} = 'exited')`,
    ),
  ],
);

/**
 * Idempotency records (control-domain `IdempotencyRecord`, design §9 `idempotency_keys`). Locally the stored
 * response is kept inline as JSON (no separate result store). Expired rows are free again and may be purged.
 */
export const idempotencyKeys = sqliteTable(
  'idempotency_keys',
  {
    ownerId: text('owner_id').notNull(),
    operation: text('operation').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    response: text('response').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [
    primaryKey({ name: 'idempotency_keys_pk', columns: [t.ownerId, t.operation, t.key] }),
    index('idempotency_keys_expires_at_idx').on(t.expiresAt),
    check('idempotency_keys_key_check', sql`length(${t.key}) BETWEEN 8 AND 128`),
    check('idempotency_keys_request_hash_check', sql`${t.requestHash} GLOB 'sha256:*' AND length(${t.requestHash}) = 71`),
    check('idempotency_keys_response_check', sql`json_valid(${t.response})`),
    check('idempotency_keys_expires_at_check', sql`${t.expiresAt} >= 0`),
  ],
);

/**
 * Audit trail of the operations on the user's projects (design §9 `audit_events`). Codes only: no request
 * bodies, process output, paths or secrets. `project_id` is null for operations that are not about a project.
 */
export const auditEvents = sqliteTable(
  'audit_events',
  {
    id: text('id').primaryKey(),
    actor: text('actor', { enum: AUDIT_ACTOR_VALUES }).notNull(),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    action: text('action').notNull(),
    result: text('result', { enum: AUDIT_RESULT_VALUES }).notNull(),
    requestId: text('request_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('audit_events_project_created_idx').on(t.projectId, t.createdAt),
    index('audit_events_created_at_idx').on(t.createdAt),
    check('audit_events_id_check', sql`${t.id} IS NOT NULL AND length(${t.id}) BETWEEN 1 AND 64`),
    check('audit_events_actor_check', sql`${t.actor} IN (${inList(AUDIT_ACTOR_VALUES)})`),
    check('audit_events_action_check', sql`length(${t.action}) BETWEEN 1 AND 64`),
    check('audit_events_result_check', sql`${t.result} IN (${inList(AUDIT_RESULT_VALUES)})`),
    check('audit_events_created_at_check', sql`${t.createdAt} >= 0`),
  ],
);
