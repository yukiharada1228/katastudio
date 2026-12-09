CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('users_n.rows', (SELECT count(*) FROM `users_n`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_n.rows', (SELECT count(*) FROM `posts_n`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_n.fk_nonnull', (SELECT count(*) FROM `posts_n` WHERE `user_id` IS NOT NULL), NULL);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_users_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users_n`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `users_n`;
--> statement-breakpoint
DROP TABLE `users_n`;
--> statement-breakpoint
ALTER TABLE `__new_users_n` RENAME TO `users_n`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `users_n`) WHERE `k` = 'users_n.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_n`) WHERE `k` = 'posts_n.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_n` WHERE `user_id` IS NOT NULL) WHERE `k` = 'posts_n.fk_nonnull';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
