-- Every division of these sports asks whether the athlete represents an
-- institution (REPRESENTATIVE_DEFINITION in sport-rules.ts). Sport managers
-- can switch it per division afterwards. Sport codes are stable (seed_sports).
UPDATE `sport_division` SET `requires_representative_status` = 1
WHERE `sport_id` IN (
	SELECT `id` FROM `sport`
	WHERE `code` IN ('football', 'basketball', 'petanque', 'table-tennis', 'badminton')
);
