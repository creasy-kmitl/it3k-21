-- Student cards were public files. Make every file a registration or an
-- athlete row uses as a student card private (studentCardGrant in
-- apps/server/src/policies/files.ts decides who else may open it).
UPDATE `uploaded_file` SET `access` = 'private'
WHERE `id` IN (
	SELECT `student_card_file_id` FROM `athlete` WHERE `student_card_file_id` IS NOT NULL
	UNION
	SELECT `student_card_file_id` FROM `sport_registration` WHERE `student_card_file_id` IS NOT NULL
);
