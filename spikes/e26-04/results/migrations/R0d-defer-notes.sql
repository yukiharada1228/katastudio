PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`body` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_notes`(`id`, `body`) SELECT `id`, `body` FROM `notes`;
--> statement-breakpoint
DROP TABLE `notes`;
--> statement-breakpoint
ALTER TABLE `__new_notes` RENAME TO `notes`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
