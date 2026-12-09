PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('users_r.rows', (SELECT count(*) FROM `users_r`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_r.rows', (SELECT count(*) FROM `posts_r`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_users_r` AS SELECT * FROM `users_r`;
--> statement-breakpoint
CREATE TABLE `__bak_posts_r` AS SELECT * FROM `posts_r`;
--> statement-breakpoint
DELETE FROM `posts_r`;
--> statement-breakpoint
DELETE FROM `users_r`;
--> statement-breakpoint
CREATE TABLE `__new_users_r` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
DROP TABLE `users_r`;
--> statement-breakpoint
ALTER TABLE `__new_users_r` RENAME TO `users_r`;
--> statement-breakpoint
INSERT INTO `users_r`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__bak_users_r`;
--> statement-breakpoint
INSERT INTO `posts_r` SELECT * FROM `__bak_posts_r`;
--> statement-breakpoint
DROP TABLE `__bak_users_r`;
--> statement-breakpoint
DROP TABLE `__bak_posts_r`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `users_r`) WHERE `k` = 'users_r.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_r`) WHERE `k` = 'posts_r.rows';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
