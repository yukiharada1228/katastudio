PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA legacy_alter_table=ON;
--> statement-breakpoint
ALTER TABLE `orgs` RENAME TO `__old_orgs`;
--> statement-breakpoint
CREATE TABLE `orgs` (
	`tenant` text NOT NULL,
	`code` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	CONSTRAINT `orgs_pk` PRIMARY KEY(`tenant`, `code`)
);
--> statement-breakpoint
INSERT INTO `orgs`(`tenant`, `code`, `name`) SELECT `tenant`, `code`, `name` FROM `__old_orgs`;
--> statement-breakpoint
DROP TABLE `__old_orgs`;
--> statement-breakpoint
PRAGMA legacy_alter_table=OFF;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
