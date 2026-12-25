ALTER TABLE `bot_token` ADD `expires_at` integer;--> statement-breakpoint
-- Tokens issued before this get the same year, counted from when they were issued.
UPDATE `bot_token` SET `expires_at` = `created_at` + 31536000000;--> statement-breakpoint
-- Racing link requests could leave a person with two Discord accounts: keep the latest.
DELETE FROM `account`
WHERE `provider_id` = 'discord'
	AND EXISTS (
		SELECT 1 FROM `account` AS `newer`
		WHERE `newer`.`user_id` = `account`.`user_id`
			AND `newer`.`provider_id` = 'discord'
			AND (`newer`.`created_at`, `newer`.`id`) > (`account`.`created_at`, `account`.`id`)
	);--> statement-breakpoint
CREATE UNIQUE INDEX `account_one_discord_uidx` ON `account` (`user_id`) WHERE "account"."provider_id" = 'discord';--> statement-breakpoint
-- A seat outlives its holder's account, but the holder's own details do not.
CREATE TRIGGER `leadership_clear_deleted_holder`
BEFORE DELETE ON `user`
BEGIN
	DELETE FROM `leadership_social`
	WHERE `leadership_id` IN (SELECT `id` FROM `leadership` WHERE `user_id` = OLD.`id`);
	UPDATE `leadership`
	SET `name` = 'ตำแหน่งว่าง', `nickname` = NULL, `phone` = NULL
	WHERE `user_id` = OLD.`id`;
END;
