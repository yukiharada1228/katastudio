CREATE TABLE `comments_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`post_id` integer NOT NULL,
	`body` text NOT NULL,
	CONSTRAINT `fk_comments_c_post_id_posts_c_id_fk` FOREIGN KEY (`post_id`) REFERENCES `posts_c`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`tenant` text NOT NULL,
	`org_code` text NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT `fk_members_tenant_org_code_orgs_tenant_code_fk` FOREIGN KEY (`tenant`,`org_code`) REFERENCES `orgs`(`tenant`,`code`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `nodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`parent_id` integer,
	`label` text,
	CONSTRAINT `fk_nodes_parent_id_nodes_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `nodes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`body` text
);
--> statement-breakpoint
CREATE TABLE `orgs` (
	`tenant` text NOT NULL,
	`code` text NOT NULL,
	`name` text,
	CONSTRAINT `orgs_pk` PRIMARY KEY(`tenant`, `code`)
);
--> statement-breakpoint
CREATE TABLE `posts_a` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	CONSTRAINT `fk_posts_a_user_id_users_a_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users_a`(`id`)
);
--> statement-breakpoint
CREATE TABLE `posts_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	CONSTRAINT `fk_posts_c_user_id_users_c_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users_c`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `posts_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer,
	`title` text NOT NULL,
	CONSTRAINT `fk_posts_n_user_id_users_n_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users_n`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `posts_r` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	CONSTRAINT `fk_posts_r_user_id_users_r_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users_r`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE `users_a` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text
);
--> statement-breakpoint
CREATE TABLE `users_c` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text
);
--> statement-breakpoint
CREATE TABLE `users_n` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text
);
--> statement-breakpoint
CREATE TABLE `users_r` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`email` text NOT NULL UNIQUE,
	`display_name` text
);
--> statement-breakpoint
CREATE INDEX `posts_c_user_idx` ON `posts_c` (`user_id`);