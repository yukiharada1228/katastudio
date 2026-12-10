CREATE TABLE `idempotency_keys` (
	`owner_id` text NOT NULL,
	`operation` text NOT NULL,
	`key` text NOT NULL,
	`request_hash` text NOT NULL,
	`response` text NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT `idempotency_keys_pk` PRIMARY KEY(`owner_id`, `operation`, `key`),
	CONSTRAINT "idempotency_keys_key_check" CHECK(length("key") BETWEEN 8 AND 128),
	CONSTRAINT "idempotency_keys_request_hash_check" CHECK("request_hash" GLOB 'sha256:*' AND length("request_hash") = 71),
	CONSTRAINT "idempotency_keys_response_check" CHECK(json_valid("response")),
	CONSTRAINT "idempotency_keys_expires_at_check" CHECK("expires_at" >= 0)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`root_path` text NOT NULL,
	`template_version` text NOT NULL,
	`template_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	CONSTRAINT "projects_id_check" CHECK("id" IS NOT NULL AND length("id") BETWEEN 1 AND 64),
	CONSTRAINT "projects_name_check" CHECK(length("name") BETWEEN 1 AND 200),
	CONSTRAINT "projects_root_path_check" CHECK(substr("root_path", 1, 1) = '/' AND length("root_path") BETWEEN 2 AND 4096),
	CONSTRAINT "projects_template_hash_check" CHECK("template_hash" GLOB 'sha256:*' AND length("template_hash") = 71),
	CONSTRAINT "projects_times_check" CHECK("created_at" >= 0 AND "updated_at" >= "created_at" AND ("deleted_at" IS NULL OR "deleted_at" >= "created_at"))
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY,
	`project_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`status` text NOT NULL,
	`generation` integer NOT NULL,
	`version` integer NOT NULL,
	`launch_attempt` integer,
	`retry_at` integer,
	`running_since` integer,
	`failure_code` text,
	`failure_attempts` integer,
	`failure_exit_code` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_workspaces_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
	CONSTRAINT "workspaces_id_check" CHECK("id" IS NOT NULL AND length("id") BETWEEN 1 AND 63),
	CONSTRAINT "workspaces_owner_id_check" CHECK(length("owner_id") BETWEEN 1 AND 64),
	CONSTRAINT "workspaces_status_check" CHECK("status" IN ('new', 'provisioning', 'running', 'stopping', 'stopped', 'error', 'deleting', 'deleted')),
	CONSTRAINT "workspaces_generation_check" CHECK(typeof("generation") = 'integer' AND "generation" >= 0),
	CONSTRAINT "workspaces_version_check" CHECK(typeof("version") = 'integer' AND "version" >= 1),
	CONSTRAINT "workspaces_updated_at_check" CHECK("updated_at" >= 0),
	CONSTRAINT "workspaces_provisioning_check" CHECK(("status" = 'provisioning') = ("launch_attempt" IS NOT NULL) AND ("launch_attempt" IS NULL OR "launch_attempt" >= 1) AND ("retry_at" IS NULL OR "status" = 'provisioning')),
	CONSTRAINT "workspaces_running_check" CHECK(("status" = 'running') = ("running_since" IS NOT NULL)),
	CONSTRAINT "workspaces_failure_check" CHECK(("status" = 'error') = ("failure_code" IS NOT NULL) AND ("failure_code" IS NULL OR "failure_code" IN ('launch_failed', 'exited', 'stop_failed', 'remove_failed')) AND ("failure_attempts" IS NULL OR "failure_code" = 'launch_failed') AND ("failure_exit_code" IS NULL OR "failure_code" = 'exited'))
);
--> statement-breakpoint
CREATE INDEX `idempotency_keys_expires_at_idx` ON `idempotency_keys` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_root_path_unique` ON `projects` (`root_path`);--> statement-breakpoint
CREATE INDEX `projects_deleted_at_idx` ON `projects` (`deleted_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `workspaces_project_active_unique` ON `workspaces` (`project_id`) WHERE status <> 'deleted';--> statement-breakpoint
CREATE INDEX `workspaces_project_id_idx` ON `workspaces` (`project_id`);