PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA legacy_alter_table=ON;
--> statement-breakpoint
ALTER TABLE `nodes` RENAME TO `__old_nodes`;
--> statement-breakpoint
CREATE TABLE `nodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`parent_id` integer,
	`label` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_nodes_parent_id_nodes_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `nodes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `nodes`(`id`, `parent_id`, `label`) SELECT `id`, `parent_id`, `label` FROM `__old_nodes`;
--> statement-breakpoint
DROP TABLE `__old_nodes`;
--> statement-breakpoint
PRAGMA legacy_alter_table=OFF;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
