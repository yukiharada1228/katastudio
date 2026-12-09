PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('notes.rows', (SELECT count(*) FROM `notes`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_notes` AS SELECT * FROM `notes`;
--> statement-breakpoint
DELETE FROM `notes`;
--> statement-breakpoint
CREATE TABLE `__new_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`body` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
DROP TABLE `notes`;
--> statement-breakpoint
ALTER TABLE `__new_notes` RENAME TO `notes`;
--> statement-breakpoint
INSERT INTO `notes`(`id`, `body`) SELECT `id`, `body` FROM `__bak_notes`;
--> statement-breakpoint
DROP TABLE `__bak_notes`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `notes`) WHERE `k` = 'notes.rows';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
