ALTER TABLE `uploaded_file` ADD `personal` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `event_checkin` ADD `impersonated_by` text;--> statement-breakpoint
ALTER TABLE `competition_score_event` ADD `voided_impersonated_by` text;--> statement-breakpoint
ALTER TABLE `competition_score_event` ADD `impersonated_by` text;--> statement-breakpoint
-- Photos and cards in use now, and cards the change log still names.
UPDATE `uploaded_file` SET `personal` = 1
WHERE `id` IN (
	SELECT json_extract(`draft`, '$.photoFileId') FROM `user_profile`
	UNION SELECT json_extract(`values`, '$.photoFileId') FROM `user_profile`
);--> statement-breakpoint
UPDATE `uploaded_file` SET `personal` = 1
WHERE `id` IN (
	SELECT `student_card_file_id` FROM `athlete`
	UNION SELECT `student_card_file_id` FROM `sport_registration`
	UNION SELECT json_extract(`changes`, '$.studentCardFileId[0]') FROM `sport_registration_change`
	UNION SELECT json_extract(`changes`, '$.studentCardFileId[1]') FROM `sport_registration_change`
);--> statement-breakpoint
-- Photos replaced before this were not recorded. Accounts that are not staff
-- upload pictures for nothing else; the purge keeps any that a page shows.
UPDATE `uploaded_file` SET `personal` = 1
WHERE `content_type` IN ('image/jpeg', 'image/png', 'image/webp')
	AND `owner_id` IN (
		SELECT `id` FROM `user`
		WHERE coalesce(`role`, '') NOT LIKE '%staff%' AND coalesce(`role`, '') NOT LIKE '%admin%'
	);
