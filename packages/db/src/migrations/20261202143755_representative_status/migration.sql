ALTER TABLE `sport_division` ADD `requires_representative_status` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `sport_registration` ADD `is_institution_representative` integer;