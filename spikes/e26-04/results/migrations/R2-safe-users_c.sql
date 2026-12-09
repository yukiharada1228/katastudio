PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('users_c.rows', (SELECT count(*) FROM `users_c`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('posts_c.rows', (SELECT count(*) FROM `posts_c`), NULL);
--> statement-breakpoint
INSERT INTO `__e26_04_row_guard` VALUES ('comments_c.rows', (SELECT count(*) FROM `comments_c`), NULL);
--> statement-breakpoint
CREATE TABLE `__bak_users_c` AS SELECT * FROM `users_c`;
--> statement-breakpoint
CREATE TABLE `__bak_posts_c` AS SELECT * FROM `posts_c`;
--> statement-breakpoint
CREATE TABLE `__bak_comments_c` AS SELECT * FROM `comments_c`;
--> statement-breakpoint
DELETE FROM `comments_c`;
--> statement-breakpoint
DELETE FROM `posts_c`;
--> statement-breakpoint
DELETE FROM `users_c`;
--> statement-breakpoint
CREATE TABLE `__new_users_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
DROP TABLE `users_c`;
--> statement-breakpoint
ALTER TABLE `__new_users_c` RENAME TO `users_c`;
--> statement-breakpoint
INSERT INTO `users_c`(`id`, `email`, `display_name`) SELECT `id`, `email`, `display_name` FROM `__bak_users_c`;
--> statement-breakpoint
INSERT INTO `posts_c` SELECT * FROM `__bak_posts_c`;
--> statement-breakpoint
INSERT INTO `comments_c` SELECT * FROM `__bak_comments_c`;
--> statement-breakpoint
DROP TABLE `__bak_users_c`;
--> statement-breakpoint
DROP TABLE `__bak_posts_c`;
--> statement-breakpoint
DROP TABLE `__bak_comments_c`;
--> statement-breakpoint
CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));
--> statement-breakpoint
INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE `__e26_04_fk_guard`;
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `users_c`) WHERE `k` = 'users_c.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `posts_c`) WHERE `k` = 'posts_c.rows';
--> statement-breakpoint
UPDATE `__e26_04_row_guard` SET `after` = (SELECT count(*) FROM `comments_c`) WHERE `k` = 'comments_c.rows';
--> statement-breakpoint
DROP TABLE `__e26_04_row_guard`;
