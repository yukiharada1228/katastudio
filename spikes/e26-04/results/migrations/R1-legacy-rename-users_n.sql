PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
PRAGMA legacy_alter_table=ON;
--> statement-breakpoint
ALTER TABLE `users_n` RENAME TO `__old_users_n`;
--> statement-breakpoint
CREATE TABLE `users_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `users_n`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__old_users_n`;
--> statement-breakpoint
DROP TABLE `__old_users_n`;
--> statement-breakpoint
PRAGMA legacy_alter_table=OFF;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
