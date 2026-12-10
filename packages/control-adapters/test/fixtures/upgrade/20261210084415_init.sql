-- Synthetic rows of a management DB at version 20261210084415_init (no real user data). The upgrade test applies
-- the migrations up to this version, inserts these rows, applies the rest and checks that every row is unchanged.
INSERT INTO projects (id, name, root_path, template_version, template_hash, created_at, updated_at, deleted_at) VALUES
  ('p-alpha', 'Alpha', '/home/example/kata/alpha', '0.1.0', 'sha256:0000000000000000000000000000000000000000000000000000000000000001', 1796860800000, 1796860800000, NULL),
  ('p-beta', 'ベータ', '/home/example/kata/beta', '0.1.0', 'sha256:0000000000000000000000000000000000000000000000000000000000000002', 1796860800000, 1796947200000, 1796947200000);
INSERT INTO workspaces (id, project_id, owner_id, status, generation, version, launch_attempt, retry_at, running_since, failure_code, failure_attempts, failure_exit_code, updated_at) VALUES
  ('ws-alpha-1', 'p-alpha', 'local', 'deleted', 4, 7, NULL, NULL, NULL, NULL, NULL, NULL, 1796860900000),
  ('ws-alpha-2', 'p-alpha', 'local', 'running', 1, 2, NULL, NULL, 1796861000000, NULL, NULL, NULL, 1796861000000),
  ('ws-beta-1', 'p-beta', 'local', 'error', 9, 12, NULL, NULL, NULL, 'exited', NULL, 137, 1796861100000);
INSERT INTO idempotency_keys (owner_id, operation, key, request_hash, response, expires_at) VALUES
  ('local', 'start', 'key-00000001', 'sha256:00000000000000000000000000000000000000000000000000000000000000aa', '{"workspaceId":"ws-alpha-2","status":"provisioning","generation":1,"attempt":1}', 1796947400000);
