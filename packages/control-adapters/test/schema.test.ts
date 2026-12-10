// The schema's constraints on a migrated DB (FK, unique, CHECK), its alignment with control-domain, and that the
// committed migrations are in sync with schema.ts (drizzle-kit generate finds nothing to generate).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_STATUSES, type FailureReason } from '@katastudio/control-domain';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../src/db/migrations.ts';
import { applyMigrations } from '../src/db/migrator.ts';
import { auditEvents, FAILURE_CODE_VALUES, idempotencyKeys, projects, WORKSPACE_STATUS_VALUES, workspaces } from '../src/db/schema.ts';
import { memoryDb, tempDir } from './helpers.ts';

const HASH = `sha256:${'0'.repeat(64)}`;

/** The SQLite message of a failed statement (Drizzle wraps it as the error's cause). */
function failure(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    const cause = (e as { cause?: unknown }).cause;
    return cause instanceof Error ? cause.message : (e as Error).message;
  }
  return 'no error';
}

function migrated() {
  const client = memoryDb();
  applyMigrations(client, { now: () => 0 });
  return { client, db: drizzle({ client }) };
}

const project = (id: string, rootPath = `/home/example/kata/${id}`) => ({ id, name: id, rootPath, templateVersion: '0.1.0', templateHash: HASH, createdAt: 1, updatedAt: 1 });
const workspace = (id: string, projectId: string, status: (typeof WORKSPACE_STATUS_VALUES)[number] = 'new') => ({ id, projectId, ownerId: 'local', status, generation: 0, version: 1, updatedAt: 1 });

describe('alignment with @katastudio/control-domain', () => {
  it('workspace statuses and failure codes are the domain values', () => {
    expect([...WORKSPACE_STATUS_VALUES]).toEqual([...WORKSPACE_STATUSES]);
    // Compile-time: every domain failure code is a DB value and vice versa.
    const domainCodes: Record<FailureReason['code'], true> = { launch_failed: true, exited: true, stop_failed: true, remove_failed: true };
    const dbCodes: Record<(typeof FAILURE_CODE_VALUES)[number], true> = domainCodes;
    expect(Object.keys(dbCodes).sort()).toEqual([...FAILURE_CODE_VALUES].sort());
  });
});

describe('constraints (normal)', () => {
  it('workspaces need an existing project; a project with workspaces cannot be deleted', () => {
    const { db } = migrated();
    expect(failure(() => db.insert(workspaces).values(workspace('ws-1', 'p-missing')).run())).toMatch(/FOREIGN KEY constraint failed/);
    db.insert(projects).values(project('p-1')).run();
    db.insert(workspaces).values(workspace('ws-1', 'p-1')).run();
    expect(failure(() => db.delete(projects).run())).toMatch(/FOREIGN KEY constraint failed/);
    expect(failure(() => db.update(projects).set({ id: 'p-2' }).run())).toMatch(/FOREIGN KEY constraint failed/);
  });

  it('one workspace per project that is not deleted; a deleted one does not block a new one', () => {
    const { db } = migrated();
    db.insert(projects).values(project('p-1')).run();
    db.insert(workspaces).values(workspace('ws-1', 'p-1')).run();
    expect(failure(() => db.insert(workspaces).values(workspace('ws-2', 'p-1')).run())).toMatch(/UNIQUE constraint failed/);
    db.update(workspaces).set({ status: 'deleted', generation: 1, version: 2 }).run();
    db.insert(workspaces).values(workspace('ws-2', 'p-1')).run();
    expect(failure(() => db.insert(workspaces).values(workspace('ws-3', 'p-1', 'stopped')).run())).toMatch(/UNIQUE constraint failed/);
  });

  it('generation and version are non-negative integers; the state columns match the status', () => {
    const { db } = migrated();
    db.insert(projects).values(project('p-1')).run();
    const base = workspace('ws-1', 'p-1');
    expect(failure(() => db.insert(workspaces).values({ ...base, generation: -1 }).run())).toMatch(/CHECK constraint failed: workspaces_generation_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, generation: 1.5 }).run())).toMatch(/CHECK constraint failed: workspaces_generation_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, version: 0 }).run())).toMatch(/CHECK constraint failed: workspaces_version_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, status: 'running' }).run())).toMatch(/workspaces_running_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, status: 'provisioning' }).run())).toMatch(/workspaces_provisioning_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, status: 'error' }).run())).toMatch(/workspaces_failure_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, status: 'error', failureCode: 'exited', failureAttempts: 3 }).run())).toMatch(/workspaces_failure_check/);
    expect(failure(() => db.insert(workspaces).values({ ...base, status: 'bogus' as 'new' }).run())).toMatch(/workspaces_status_check/);
    db.insert(workspaces).values({ ...base, status: 'provisioning', launchAttempt: 2, retryAt: 10 }).run();
  });

  it('the project registry: absolute, unique folder (also against soft-deleted projects)', () => {
    const { db } = migrated();
    db.insert(projects).values({ ...project('p-1', '/home/example/kata/a'), deletedAt: 2 }).run();
    expect(failure(() => db.insert(projects).values(project('p-2', '/home/example/kata/a')).run())).toMatch(/UNIQUE constraint failed: projects.root_path/);
    expect(failure(() => db.insert(projects).values(project('p-3', 'kata/a')).run())).toMatch(/projects_root_path_check/);
    expect(failure(() => db.insert(projects).values({ ...project('p-4'), templateHash: 'abc' }).run())).toMatch(/projects_template_hash_check/);
    expect(failure(() => db.insert(projects).values({ ...project('p-5'), updatedAt: 0 }).run())).toMatch(/projects_times_check/);
  });

  it('TEXT primary keys reject NULL (SQLite would otherwise accept it)', () => {
    const { client } = migrated();
    expect(() => client.exec(`INSERT INTO projects (id, name, root_path, template_version, template_hash, created_at, updated_at) VALUES (NULL, 'n', '/a', '0', '${HASH}', 0, 0)`)).toThrow(/projects_id_check/);
    expect(() => client.exec("INSERT INTO audit_events (id, actor, action, result, created_at) VALUES (NULL, 'user', 'a', 'succeeded', 0)")).toThrow(/audit_events_id_check/);
    expect(() => client.exec("INSERT INTO workspaces (id, project_id, owner_id, status, generation, version, updated_at) VALUES (NULL, 'p', 'o', 'new', 0, 1, 0)")).toThrow(/workspaces_id_check|FOREIGN KEY/);
  });

  it('idempotency keys are unique per (owner, operation, key) and hold valid JSON', () => {
    const { db } = migrated();
    const rec = { ownerId: 'local', operation: 'start', key: 'key-00000001', requestHash: HASH, response: '{"status":"new"}', expiresAt: 5 };
    db.insert(idempotencyKeys).values(rec).run();
    expect(failure(() => db.insert(idempotencyKeys).values(rec).run())).toMatch(/UNIQUE constraint failed/);
    db.insert(idempotencyKeys).values({ ...rec, operation: 'stop' }).run();
    expect(failure(() => db.insert(idempotencyKeys).values({ ...rec, key: 'key-00000002', response: '{' }).run())).toMatch(/idempotency_keys_response_check/);
    expect(failure(() => db.insert(idempotencyKeys).values({ ...rec, key: 'short' }).run())).toMatch(/idempotency_keys_key_check/);
  });

  it('audit events reference an existing project or none', () => {
    const { db } = migrated();
    const ev = { id: 'ev-1', actor: 'user' as const, action: 'project.create', result: 'succeeded' as const, createdAt: 1 };
    db.insert(auditEvents).values(ev).run();
    expect(failure(() => db.insert(auditEvents).values({ ...ev, id: 'ev-2', projectId: 'p-missing' }).run())).toMatch(/FOREIGN KEY constraint failed/);
    expect(failure(() => db.insert(auditEvents).values({ ...ev, id: 'ev-3', actor: 'someone' as 'user' }).run())).toMatch(/audit_events_actor_check/);
  });
});

describe('migrations are in sync with schema.ts', () => {
  it('drizzle-kit 1.0.0-rc.6 generate finds no schema changes', () => {
    const pkg = join(import.meta.dirname, '..');
    const bin = [join(pkg, 'node_modules', 'drizzle-kit', 'bin.cjs'), join(pkg, 'node_modules', 'drizzle-kit', 'bin.js'), join(pkg, '..', '..', 'node_modules', 'drizzle-kit', 'bin.js')].find((p) => existsSync(p));
    expect(bin, 'drizzle-kit is not installed').toBeDefined();
    const out = join(tempDir(), 'migrations');
    cpSync(MIGRATIONS_DIR, out, { recursive: true });
    const r = spawnSync(process.execPath, [bin as string, 'generate', '--dialect', 'sqlite', '--schema', './src/db/schema.ts', '--out', out, '--output', 'json'], { cwd: pkg, encoding: 'utf8', timeout: 60_000 });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout.trim().split('\n').pop() as string)).toEqual({ status: 'no_changes', dialect: 'sqlite' });
  }, 60_000);
});
