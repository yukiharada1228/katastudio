PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_users_r` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_r`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_r`;
--> statement-breakpoint
DROP TABLE `users_r`;
--> statement-breakpoint
ALTER TABLE `__new_users_r` RENAME TO `users_r`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
