CREATE TABLE `staff_notice_seen` (
	`user_id` text PRIMARY KEY,
	`seen_at` integer NOT NULL,
	CONSTRAINT `fk_staff_notice_seen_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
