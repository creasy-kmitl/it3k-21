-- Competition schedule and rule fixes for IT3K 21 (table tennis team divisions,
-- TFT team format, folk walk-in check-in, basketball/chairball 2/1/0 standings,
-- chairball 1-period OT, table tennis 30-point cap, ROV Bo3, Valorant/TFT tiebreaks).
-- Idempotent and only updates competition settings on divisions still at version 1.
WITH `seed` (`code`, `name`, `gender`, `sort`) AS (VALUES
	('table-tennis-team-male', 'เทเบิลเทนนิส ทีมชาย', 'male', 60),
	('table-tennis-team-female', 'เทเบิลเทนนิส ทีมหญิง', 'female', 70)
)
INSERT INTO `sport_division` (
	`id`, `sport_id`, `code`, `name`, `gender`, `format`,
	`requires_shirt_number`, `requires_badminton_rank`, `requires_game_profile`, `requires_representative_status`,
	`sort_order`, `max_teams_per_institution`, `team_min_size`, `team_max_size`, `gender_minimums`,
	`max_officials`, `lineup_starters`, `lineup_max_subs`, `scoring_config`, `standings_config`, `checkin_mode`
)
SELECT
	lower(hex(randomblob(16))), `sport`.`id`, `seed`.`code`, `seed`.`name`, `seed`.`gender`, 'team',
	0, 0, 0, 1,
	`seed`.`sort`, 1, 3, 5, NULL,
	1, 3, 2, '{"engine":"series","gamesToWin":3,"gameLabel":"คู่","fromSubMatches":true}', NULL, 'kiosk'
FROM `seed`
JOIN `sport` ON `sport`.`code` = 'table-tennis'
WHERE NOT EXISTS (SELECT 1 FROM `sport_division` WHERE `sport_division`.`code` = `seed`.`code`);--> statement-breakpoint
UPDATE `sport_division` SET `format` = 'team' WHERE `code` = 'esports-tft';--> statement-breakpoint
UPDATE `sport_division` SET `allow_walkin` = 1 WHERE `code` IN ('folk-tug-of-war', 'folk-relay', 'folk-obstacle-eating') AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `standings_config` = '{"win":2,"draw":0,"loss":1,"forfeit":0,"tiebreaks":["headToHead","scoreDiff","scoreFor"]}' WHERE `code` IN ('basketball-5x5-male', 'basketball-3x3-female', 'chairball-male', 'chairball-female') AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `scoring_config` = '{"engine":"points","buttons":[1,2],"periods":{"count":2,"label":"ครึ่ง"},"overtime":{"label":"ต่อเวลา","maxPeriods":1},"targetScore":null,"targetWinBy":null,"allowDraw":false,"shootout":{"label":"ยิงโทษ","kicks":5},"clock":null}' WHERE `code` IN ('chairball-male', 'chairball-female') AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `scoring_config` = '{"engine":"sets","pointsPerSet":11,"winBy":2,"cap":30,"setsToWin":3,"intervalAt":null,"setLabel":"เกม"}' WHERE `code` IN ('table-tennis-singles-male', 'table-tennis-singles-female', 'table-tennis-doubles-male', 'table-tennis-doubles-female', 'table-tennis-doubles-mixed') AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `scoring_config` = '{"engine":"series","gamesToWin":2,"gameLabel":"เกม","fromSubMatches":false}' WHERE `code` = 'esports-rov' AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `standings_config` = '{"win":1,"draw":0,"loss":0,"forfeit":0,"tiebreaks":["headToHead","pointDiff","scoreDiff","scoreFor"]}' WHERE `code` = 'esports-valorant' AND `competition_version` = 1;--> statement-breakpoint
UPDATE `sport_division` SET `standings_config` = '{"win":1,"draw":0,"loss":0,"forfeit":0,"tiebreaks":["firstPlaces","topFour","recentGame","scoreFor"]}' WHERE `code` = 'esports-tft' AND `competition_version` = 1;
