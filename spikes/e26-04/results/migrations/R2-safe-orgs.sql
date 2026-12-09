PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('orgs.rows', (SELECT count(*) FROM `orgs`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('members.rows', (SELECT count(*) FROM `members`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_orgs` AS SELECT * FROM `orgs`;
--> statement-breakpoint
CREATE TABLE `__bak_members` AS SELECT * FROM `members`;
--> statement-breakpoint
DELETE FROM `members`;
--> statement-breakpoint
DELETE FROM `orgs`;
--> statement-breakpoint
CREATE TABLE `__new_orgs` (
	`tenant` text NOT NULL,
	`code` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	CONSTRAINT `orgs_pk` PRIMARY KEY(`tenant`, `code`)
);
--> statement-breakpoint
DROP TABLE `orgs`;
--> statement-breakpoint
ALTER TABLE `__new_orgs` RENAME TO `orgs`;
--> statement-breakpoint
INSERT INTO `orgs`(`tenant`, `code`, `name`) SELECT `tenant`, `code`, `name` FROM `__bak_orgs`;
--> statement-breakpoint
INSERT INTO `members` SELECT * FROM `__bak_members`;
--> statement-breakpoint
DROP TABLE `__bak_orgs`;
--> statement-breakpoint
DROP TABLE `__bak_members`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `orgs`) WHERE `k` = 'orgs.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `members`) WHERE `k` = 'members.rows';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
