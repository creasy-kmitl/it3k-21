ALTER TABLE `sport_division` ADD `allow_walkin` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `competition_match_participant` ADD `source_group_id` text REFERENCES competition_group(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `competition_match_participant` ADD `source_rank` integer;--> statement-breakpoint
CREATE INDEX `competition_participant_source_group_idx` ON `competition_match_participant` (`source_group_id`);