PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_users_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_c`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_c`;
--> statement-breakpoint
DROP TABLE `users_c`;
--> statement-breakpoint
ALTER TABLE `__new_users_c` RENAME TO `users_c`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;
