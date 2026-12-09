PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_orgs` (
	`tenant` text NOT NULL,
	`code` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	CONSTRAINT `orgs_pk` PRIMARY KEY(`tenant`, `code`)
);
--> statement-breakpoint
INSERT INTO `__new_orgs`(`tenant`, `code`, `name`) SELECT `tenant`, `code`, `name` FROM `orgs`;
--> statement-breakpoint
DROP TABLE `orgs`;
--> statement-breakpoint
ALTER TABLE `__new_orgs` RENAME TO `orgs`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
