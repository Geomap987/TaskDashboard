-- STRICT is applied in committed SQL because Drizzle's SQLite schema DSL does
-- not currently represent the table option.
CREATE TABLE `access_codes` (
	`id` integer PRIMARY KEY NOT NULL,
	`hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "access_codes_singleton_check" CHECK("access_codes"."id" = 1),
	CONSTRAINT "access_codes_hash_length_check" CHECK(length("access_codes"."hash") BETWEEN 1 AND 255),
	CONSTRAINT "access_codes_hash_nul_check" CHECK(instr("access_codes"."hash", char(0)) = 0),
	CONSTRAINT "access_codes_created_at_check" CHECK("access_codes"."created_at" > 0),
	CONSTRAINT "access_codes_updated_at_check" CHECK("access_codes"."updated_at" > 0),
	CONSTRAINT "access_codes_timestamp_order_check" CHECK("access_codes"."updated_at" >= "access_codes"."created_at")
) STRICT;
--> statement-breakpoint
CREATE TABLE `app_metadata` (
	`id` integer PRIMARY KEY NOT NULL,
	`initialized_at` integer NOT NULL,
	CONSTRAINT "app_metadata_singleton_check" CHECK("app_metadata"."id" = 1),
	CONSTRAINT "app_metadata_initialized_at_check" CHECK("app_metadata"."initialized_at" > 0)
) STRICT;
--> statement-breakpoint
CREATE TABLE `board_columns` (
	`id` text PRIMARY KEY NOT NULL,
	`board_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`board_id`) REFERENCES `boards`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "board_columns_id_length_check" CHECK(length("board_columns"."id") BETWEEN 1 AND 100),
	CONSTRAINT "board_columns_id_nul_check" CHECK(instr("board_columns"."id", char(0)) = 0),
	CONSTRAINT "board_columns_board_check" CHECK("board_columns"."board_id" = 1),
	CONSTRAINT "board_columns_name_length_check" CHECK(length("board_columns"."name") BETWEEN 1 AND 30),
	CONSTRAINT "board_columns_name_nul_check" CHECK(instr("board_columns"."name", char(0)) = 0),
	CONSTRAINT "board_columns_name_trim_check" CHECK("board_columns"."name" = trim("board_columns"."name")),
	CONSTRAINT "board_columns_position_check" CHECK("board_columns"."position" BETWEEN 0 AND 3)
) STRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX `board_columns_board_name_unique` ON `board_columns` (`board_id`,"name" COLLATE NOCASE);--> statement-breakpoint
CREATE UNIQUE INDEX `board_columns_board_position_unique` ON `board_columns` (`board_id`,`position`);--> statement-breakpoint
CREATE TABLE `boards` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "boards_singleton_check" CHECK("boards"."id" = 1),
	CONSTRAINT "boards_version_check" CHECK("boards"."version" >= 1),
	CONSTRAINT "boards_created_at_check" CHECK("boards"."created_at" > 0),
	CONSTRAINT "boards_updated_at_check" CHECK("boards"."updated_at" > 0),
	CONSTRAINT "boards_timestamp_order_check" CHECK("boards"."updated_at" >= "boards"."created_at")
) STRICT;
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` blob PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "sessions_token_hash_length_check" CHECK(length("sessions"."token_hash") = 32),
	CONSTRAINT "sessions_created_at_check" CHECK("sessions"."created_at" > 0),
	CONSTRAINT "sessions_expiration_check" CHECK("sessions"."expires_at" > "sessions"."created_at")
) STRICT;
--> statement-breakpoint
CREATE INDEX `sessions_expires_at_index` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`column_id` text NOT NULL,
	`title` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`column_id`) REFERENCES `board_columns`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tasks_id_length_check" CHECK(length("tasks"."id") BETWEEN 1 AND 100),
	CONSTRAINT "tasks_id_nul_check" CHECK(instr("tasks"."id", char(0)) = 0),
	CONSTRAINT "tasks_title_length_check" CHECK(length("tasks"."title") BETWEEN 1 AND 80),
	CONSTRAINT "tasks_title_nul_check" CHECK(instr("tasks"."title", char(0)) = 0),
	CONSTRAINT "tasks_title_trim_check" CHECK("tasks"."title" = trim("tasks"."title")),
	CONSTRAINT "tasks_details_length_check" CHECK(length("tasks"."details") <= 600),
	CONSTRAINT "tasks_details_nul_check" CHECK(instr("tasks"."details", char(0)) = 0),
	CONSTRAINT "tasks_details_trim_check" CHECK("tasks"."details" = trim("tasks"."details")),
	CONSTRAINT "tasks_position_check" CHECK("tasks"."position" >= 0),
	CONSTRAINT "tasks_created_at_check" CHECK("tasks"."created_at" > 0),
	CONSTRAINT "tasks_updated_at_check" CHECK("tasks"."updated_at" > 0),
	CONSTRAINT "tasks_timestamp_order_check" CHECK("tasks"."updated_at" >= "tasks"."created_at")
) STRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_column_position_unique` ON `tasks` (`column_id`,`position`);
