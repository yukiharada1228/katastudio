PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('nodes.rows', (SELECT count(*) FROM `nodes`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('nodes.parent_nonnull', (SELECT count(parent_id) FROM `nodes`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_nodes` AS SELECT * FROM `nodes`;
--> statement-breakpoint
DELETE FROM `nodes`;
--> statement-breakpoint
CREATE TABLE `__new_nodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`parent_id` integer,
	`label` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_nodes_parent_id_nodes_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `nodes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
DROP TABLE `nodes`;
--> statement-breakpoint
ALTER TABLE `__new_nodes` RENAME TO `nodes`;
--> statement-breakpoint
INSERT INTO `nodes`(`id`, `parent_id`, `label`) SELECT `id`, `parent_id`, `label` FROM `__bak_nodes`;
--> statement-breakpoint
DROP TABLE `__bak_nodes`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `nodes`) WHERE `k` = 'nodes.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(parent_id) FROM `nodes`) WHERE `k` = 'nodes.parent_nonnull';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
