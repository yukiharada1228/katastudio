-- Synthetic rows of a management DB at version 20261210084420_audit_events (no real user data). See
-- 20261210084415_init.sql.
INSERT INTO audit_events (id, actor, project_id, action, result, request_id, created_at) VALUES
  ('ev-0001', 'user', 'p-alpha', 'workspace.start', 'succeeded', 'req-0001', 1796861000000),
  ('ev-0002', 'studio', NULL, 'studio.start', 'succeeded', NULL, 1796861000001);
