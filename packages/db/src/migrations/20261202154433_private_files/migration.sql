ALTER TABLE `uploaded_file` ADD `access` text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE `uploaded_file` ADD `allow_roles` text;