-- The five categories the map had in code, under the keys venues already hold.
-- Venue managers edit, add and remove them afterwards at /staff/venues.
INSERT INTO `venue_category` (`id`, `name`, `icon`, `holds_events`, `shown_first`, `sort_order`) VALUES
	('arena', 'สนามและจุดจัดกิจกรรม', 'arena', 1, 1, 0),
	('building', 'อาคารคณะ', 'building', 1, 0, 1),
	('food', 'โรงอาหาร', 'food', 0, 0, 2),
	('toilet', 'ห้องน้ำ', 'toilet', 0, 0, 3),
	('first-aid', 'จุดปฐมพยาบาล', 'first-aid', 0, 0, 4)
ON CONFLICT DO NOTHING;
