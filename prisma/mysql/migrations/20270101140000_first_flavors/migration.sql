-- The flavors and sizes a new database starts with, so a nota can be written at
-- once (the same list as src/lib/flavors.ts). Only what is missing is added; what
-- is already there stays as it is. Prices start at 0 ("belum ada harga"): the
-- real ones are filled in on the Produk page, or typed in the nota.
INSERT INTO `Flavor` (`id`, `name`, `description`, `accent`, `image`, `createdAt`)
SELECT f.`id`, f.`name`, f.`description`, f.`accent`, f.`image`, f.`createdAt` FROM (
  SELECT 'wijen' AS `id`, 'Wijen' AS `name`, 'Rasa original khas Sempe dengan taburan wijen yang gurih dan renyah.' AS `description`, '#C9A227' AS `accent`, '/images/product3.png' AS `image`, TIMESTAMP '2027-01-01 00:00:00.001' AS `createdAt` UNION ALL
  SELECT 'pisang', 'Pisang', 'Manis legit aroma pisang yang berpadu sempurna dengan renyahnya sempe.', '#E6B41E', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.002' UNION ALL
  SELECT 'keju', 'Keju', 'Gurih keju melimpah yang lumer di setiap gigitan.', '#E8920C', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.003' UNION ALL
  SELECT 'durian', 'Durian', 'Aroma legit khas durian untuk penggemar si raja buah.', '#A7B34D', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.004' UNION ALL
  SELECT 'cocopandan', 'Cocopandan', 'Perpaduan manis cocopandan yang segar dan menggoda.', '#D9536B', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.005' UNION ALL
  SELECT 'cokelat', 'Cokelat', 'Manisnya cokelat lembut yang memanjakan lidah.', '#6F4E37', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.006' UNION ALL
  SELECT 'brownies', 'Brownies', 'Perpaduan cokelat pekat ala brownies yang kaya rasa.', '#4A2C2A', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.007' UNION ALL
  SELECT 'kopi', 'Kopi', 'Rasa kopi khas yang pas untuk para pecinta kopi.', '#3C2F2A', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.008' UNION ALL
  SELECT 'cappuccino', 'Cappuccino', 'Aroma cappuccino yang creamy dan menggugah selera.', '#B08968', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.009' UNION ALL
  SELECT 'mocha', 'Mocha', 'Paduan kopi dan cokelat mocha yang lembut dan nikmat.', '#7B5E47', '/images/product3.png', TIMESTAMP '2027-01-01 00:00:00.010'
) f
WHERE NOT EXISTS (SELECT 1 FROM `Flavor` x WHERE x.`id` = f.`id` OR LOWER(x.`name`) = LOWER(f.`name`));

INSERT INTO `Size` (`label`, `price`)
SELECT s.`label`, 0 FROM (
  SELECT '150gr' AS `label`, 1 AS `pos` UNION ALL
  SELECT '230gr', 2 UNION ALL
  SELECT '250gr', 3 UNION ALL
  SELECT '350gr', 4 UNION ALL
  SELECT '500gr', 5 UNION ALL
  SELECT '700gr', 6 UNION ALL
  SELECT '3kg (karton)', 7 UNION ALL
  SELECT '3kg (kaleng)', 8
) s
WHERE NOT EXISTS (SELECT 1 FROM `Size` x WHERE x.`label` = s.`label`)
ORDER BY s.`pos`;

-- The Produk page changes prices that exist, so every combination gets a row.
INSERT INTO `FlavorPrice` (`flavorId`, `sizeId`, `price`)
SELECT f.`id`, s.`id`, 0 FROM `Flavor` f CROSS JOIN `Size` s
WHERE NOT EXISTS (SELECT 1 FROM `FlavorPrice` x WHERE x.`flavorId` = f.`id` AND x.`sizeId` = s.`id`);

-- INSERT ... SELECT skips ids here; continue after the last one, as PostgreSQL does.
ALTER TABLE `Size` AUTO_INCREMENT = 1;
ALTER TABLE `FlavorPrice` AUTO_INCREMENT = 1;
