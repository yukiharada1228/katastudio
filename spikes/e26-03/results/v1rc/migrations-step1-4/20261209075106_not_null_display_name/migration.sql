PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL,
	`created_at` integer
);
--> statement-breakpoint
INSERT INTO `__new_users`(`id`, `email`, `display_name`, `created_at`) SELECT `id`, `email`, `display_name`, `created_at` FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
PRAGMA foreign_keys=ON;