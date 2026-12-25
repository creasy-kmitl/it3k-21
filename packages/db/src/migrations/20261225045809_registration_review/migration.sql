ALTER TABLE `sport_registration` ADD `student_id` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sport_registration` ADD `profile_changed_at` integer;--> statement-breakpoint
UPDATE `sport_registration` SET `student_id` = coalesce(
	(SELECT `athlete`.`student_id` FROM `athlete` WHERE `athlete`.`user_id` = `sport_registration`.`user_id`),
	''
);--> statement-breakpoint
CREATE INDEX `sport_registration_student_idx` ON `sport_registration` (`student_id`) WHERE student_id <> '';--> statement-breakpoint
-- Only an approval takes a shirt number or rank; applying for one does not.
DROP INDEX `sport_registration_shirt_uidx`;--> statement-breakpoint
CREATE UNIQUE INDEX `sport_registration_shirt_uidx` ON `sport_registration` (`division_id`,`institution`,`shirt_number`) WHERE shirt_number IS NOT NULL AND status = 'approved';--> statement-breakpoint
DROP INDEX `sport_registration_rank_uidx`;--> statement-breakpoint
CREATE UNIQUE INDEX `sport_registration_rank_uidx` ON `sport_registration` (`division_id`,`institution`,`badminton_rank`) WHERE badminton_rank IS NOT NULL AND status = 'approved';--> statement-breakpoint
-- Cards replaced before 20261202154434_private_student_cards are named only in
-- the change log, so that migration left them public.
UPDATE `uploaded_file` SET `access` = 'private'
WHERE `id` IN (
	SELECT json_extract(`changes`, '$.studentCardFileId[0]') FROM `sport_registration_change`
	UNION
	SELECT json_extract(`changes`, '$.studentCardFileId[1]') FROM `sport_registration_change`
);
