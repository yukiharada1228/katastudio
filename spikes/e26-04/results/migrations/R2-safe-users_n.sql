PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('users_n.rows', (SELECT count(*) FROM `users_n`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_n.rows', (SELECT count(*) FROM `posts_n`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_n.fk_nonnull', (SELECT count(*) FROM `posts_n` WHERE `user_id` IS NOT NULL), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_users_n` AS SELECT * FROM `users_n`;
--> statement-breakpoint
CREATE TABLE `__bak_posts_n` AS SELECT * FROM `posts_n`;
--> statement-breakpoint
DELETE FROM `posts_n`;
--> statement-breakpoint
DELETE FROM `users_n`;
--> statement-breakpoint
CREATE TABLE `__new_users_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
DROP TABLE `users_n`;
--> statement-breakpoint
ALTER TABLE `__new_users_n` RENAME TO `users_n`;
--> statement-breakpoint
INSERT INTO `users_n`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__bak_users_n`;
--> statement-breakpoint
INSERT INTO `posts_n` SELECT * FROM `__bak_posts_n`;
--> statement-breakpoint
DROP TABLE `__bak_users_n`;
--> statement-breakpoint
DROP TABLE `__bak_posts_n`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `users_n`) WHERE `k` = 'users_n.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_n`) WHERE `k` = 'posts_n.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_n` WHERE `user_id` IS NOT NULL) WHERE `k` = 'posts_n.fk_nonnull';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
