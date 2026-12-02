PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sessions` (
	`token_hash` blob PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`device_label` text DEFAULT 'Unknown device' NOT NULL,
	`last_seen_at` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "sessions_token_hash_length_check" CHECK(length("__new_sessions"."token_hash") = 32),
	CONSTRAINT "sessions_created_at_check" CHECK("__new_sessions"."created_at" > 0),
	CONSTRAINT "sessions_expiration_check" CHECK("__new_sessions"."expires_at" > "__new_sessions"."created_at"),
	CONSTRAINT "sessions_device_label_check" CHECK(length("__new_sessions"."device_label") BETWEEN 1 AND 80),
	CONSTRAINT "sessions_last_seen_at_check" CHECK("__new_sessions"."last_seen_at" >= 0)
) STRICT;
--> statement-breakpoint
INSERT INTO `__new_sessions`("token_hash", "created_at", "expires_at", "last_seen_at") SELECT "token_hash", "created_at", "expires_at", "created_at" FROM `sessions`;--> statement-breakpoint
DROP TABLE `sessions`;--> statement-breakpoint
ALTER TABLE `__new_sessions` RENAME TO `sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `sessions_expires_at_index` ON `sessions` (`expires_at`);