PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA legacy_alter_table=ON;
--> statement-breakpoint
ALTER TABLE `users_a` RENAME TO `__old_users_a`;
--> statement-breakpoint
CREATE TABLE `users_a` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `users_a`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__old_users_a`;
--> statement-breakpoint
DROP TABLE `__old_users_a`;
--> statement-breakpoint
PRAGMA legacy_alter_table=OFF;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
