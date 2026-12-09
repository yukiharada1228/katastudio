PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('users_a.rows', (SELECT count(*) FROM `users_a`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_a.rows', (SELECT count(*) FROM `posts_a`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_users_a` AS SELECT * FROM `users_a`;
--> statement-breakpoint
CREATE TABLE `__bak_posts_a` AS SELECT * FROM `posts_a`;
--> statement-breakpoint
DELETE FROM `posts_a`;
--> statement-breakpoint
DELETE FROM `users_a`;
--> statement-breakpoint
CREATE TABLE `__new_users_a` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
DROP TABLE `users_a`;
--> statement-breakpoint
ALTER TABLE `__new_users_a` RENAME TO `users_a`;
--> statement-breakpoint
INSERT INTO `users_a`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__bak_users_a`;
--> statement-breakpoint
INSERT INTO `posts_a` SELECT * FROM `__bak_posts_a`;
--> statement-breakpoint
DROP TABLE `__bak_users_a`;
--> statement-breakpoint
DROP TABLE `__bak_posts_a`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `users_a`) WHERE `k` = 'users_a.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_a`) WHERE `k` = 'posts_a.rows';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
