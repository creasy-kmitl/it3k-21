CREATE TABLE `venue_category` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`holds_events` integer DEFAULT false NOT NULL,
	`shown_first` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `venue` ADD `thumbnail_url` text;--> statement-breakpoint
CREATE UNIQUE INDEX `venue_category_name_uidx` ON `venue_category` (`name`);