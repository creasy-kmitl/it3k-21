-- The campus places the public map starts with: faculty buildings, canteens and
-- the like. Venue managers edit, add and remove them afterwards at
-- /staff/venues. A place that already has one of these names stays as it is.
INSERT INTO `venue` (`id`, `name`, `category`, `latitude`, `longitude`) VALUES
	(lower(hex(randomblob(16))), 'สนามกีฬากลาง', 'arena', 13.73019, 100.7722394),
	(lower(hex(randomblob(16))), 'ศูนย์กีฬาพระจอมเกล้า ลาดกระบัง', 'arena', 13.7285988, 100.7727661),
	(lower(hex(randomblob(16))), 'คณะเทคโนโลยีสารสนเทศ', 'building', 13.7309852, 100.7813185),
	(lower(hex(randomblob(16))), 'คณะบริหารธุรกิจ', 'building', 13.7298109, 100.7818319),
	(lower(hex(randomblob(16))), 'คณะทันตแพทยศาสตร์', 'building', 13.7311233, 100.7802248),
	(lower(hex(randomblob(16))), 'คณะวิทยาศาสตร์', 'building', 13.7301496, 100.7799547),
	(lower(hex(randomblob(16))), 'คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี', 'building', 13.7296905, 100.7806032),
	(lower(hex(randomblob(16))), 'คณะศิลปศาสตร์', 'building', 13.7296712, 100.7811754),
	(lower(hex(randomblob(16))), 'คณะเทคโนโลยีนวัตกรรมบูรณาการ', 'building', 13.7299747, 100.7752962),
	(lower(hex(randomblob(16))), 'คณะวิศวกรรมศาสตร์', 'building', 13.7274977, 100.7723564),
	(lower(hex(randomblob(16))), 'คณะสถาปัตยกรรม ศิลปะและการออกแบบ', 'building', 13.7254774, 100.7772802),
	(lower(hex(randomblob(16))), 'คณะเทคโนโลยีเกษตร', 'building', 13.7261725, 100.7791781),
	(lower(hex(randomblob(16))), 'คณะอุตสาหกรรมอาหาร', 'building', 13.7274031, 100.7804964),
	(lower(hex(randomblob(16))), 'คณะแพทยศาสตร์', 'building', 13.7311174, 100.7755184),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะเทคโนโลยีสารสนเทศ', 'food', 13.731159, 100.78209),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะครุศาสตร์', 'food', 13.7291471, 100.7805129),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะวิทยาศาสตร์', 'food', 13.729063, 100.7794555),
	(lower(hex(randomblob(16))), 'โรงอาหารหอสมุดกลาง', 'food', 13.7280926, 100.779127),
	(lower(hex(randomblob(16))), 'อาคารสมเด็จพระเทพ F (โรงอาหารพระเทพ)', 'food', 13.730028, 100.7759755),
	(lower(hex(randomblob(16))), 'โรงอาหารเฟส 3', 'food', 13.7288048, 100.7752631),
	(lower(hex(randomblob(16))), 'โรงอาหารถิ่นชงโค', 'food', 13.7278001, 100.7747406),
	(lower(hex(randomblob(16))), 'โรงอาหารวิศวกรรมศาสตร์ (เก่า)', 'food', 13.7270329, 100.7757634),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะสถาปัตยกรรมศาสตร์', 'food', 13.7245556, 100.7761344),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะวิศวกรรมศาสตร์ (ใหม่)', 'food', 13.7268784, 100.7720075),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะพยาบาล', 'food', 13.7268841, 100.7785734),
	(lower(hex(randomblob(16))), 'โรงอาหารคณะเทคโนโลยีเกษตร', 'food', 13.7252515, 100.7806209),
	(lower(hex(randomblob(16))), 'ห้องน้ำโรงอาหารคณะเทคโนโลยีสารสนเทศ', 'toilet', 13.7312564, 100.782226)
ON CONFLICT (`name`) DO NOTHING;
