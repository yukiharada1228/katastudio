PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_nodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`parent_id` integer,
	`label` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_nodes_parent_id_nodes_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `nodes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_nodes`(`id`, `parent_id`, `label`) SELECT `id`, `parent_id`, `label` FROM `nodes`;--> statement-breakpoint
DROP TABLE `nodes`;--> statement-breakpoint
ALTER TABLE `__new_nodes` RENAME TO `nodes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`body` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_notes`(`id`, `body`) SELECT `id`, `body` FROM `notes`;--> statement-breakpoint
DROP TABLE `notes`;--> statement-breakpoint
ALTER TABLE `__new_notes` RENAME TO `notes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_orgs` (
	`tenant` text NOT NULL,
	`code` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	CONSTRAINT `orgs_pk` PRIMARY KEY(`tenant`, `code`)
);
--> statement-breakpoint
INSERT INTO `__new_orgs`(`tenant`, `code`, `name`) SELECT `tenant`, `code`, `name` FROM `orgs`;--> statement-breakpoint
DROP TABLE `orgs`;--> statement-breakpoint
ALTER TABLE `__new_orgs` RENAME TO `orgs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users_a` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_a`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_a`;--> statement-breakpoint
DROP TABLE `users_a`;--> statement-breakpoint
ALTER TABLE `__new_users_a` RENAME TO `users_a`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_c`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_c`;--> statement-breakpoint
DROP TABLE `users_c`;--> statement-breakpoint
ALTER TABLE `__new_users_c` RENAME TO `users_c`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_n`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_n`;--> statement-breakpoint
DROP TABLE `users_n`;--> statement-breakpoint
ALTER TABLE `__new_users_n` RENAME TO `users_n`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users_r` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_r`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_r`;--> statement-breakpoint
DROP TABLE `users_r`;--> statement-breakpoint
ALTER TABLE `__new_users_r` RENAME TO `users_r`;--> statement-breakpoint
PRAGMA foreign_keys=ON;