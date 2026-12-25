CREATE TABLE `sport_checkin_code` (
	`code` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT `fk_sport_checkin_code_user_id_athlete_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `athlete`(`user_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`key` text NOT NULL,
	`window_ends_at` integer NOT NULL,
	`count` integer NOT NULL,
	CONSTRAINT `rate_limit_pk` PRIMARY KEY(`key`, `window_ends_at`)
);
--> statement-breakpoint
CREATE INDEX `sport_checkin_code_user_idx` ON `sport_checkin_code` (`user_id`);