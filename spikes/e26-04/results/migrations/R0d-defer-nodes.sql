PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_nodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`parent_id` integer,
	`label` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_nodes_parent_id_nodes_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `nodes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_nodes`(`id`, `parent_id`, `label`) SELECT `id`, `parent_id`, `label` FROM `nodes`;
--> statement-breakpoint
DROP TABLE `nodes`;
--> statement-breakpoint
ALTER TABLE `__new_nodes` RENAME TO `nodes`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
