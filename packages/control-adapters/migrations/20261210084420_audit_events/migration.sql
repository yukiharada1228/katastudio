CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY,
	`actor` text NOT NULL,
	`project_id` text,
	`action` text NOT NULL,
	`result` text NOT NULL,
	`request_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_audit_events_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
	CONSTRAINT "audit_events_id_check" CHECK("id" IS NOT NULL AND length("id") BETWEEN 1 AND 64),
	CONSTRAINT "audit_events_actor_check" CHECK("actor" IN ('user', 'studio')),
	CONSTRAINT "audit_events_action_check" CHECK(length("action") BETWEEN 1 AND 64),
	CONSTRAINT "audit_events_result_check" CHECK("result" IN ('succeeded', 'failed', 'refused')),
	CONSTRAINT "audit_events_created_at_check" CHECK("created_at" >= 0)
);
--> statement-breakpoint
CREATE INDEX `audit_events_project_created_idx` ON `audit_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_events_created_at_idx` ON `audit_events` (`created_at`);