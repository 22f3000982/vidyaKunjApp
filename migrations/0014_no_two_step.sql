UPDATE `staff` SET `totp` = NULL, `totp_new` = NULL, `recovery` = '[]' WHERE `totp` IS NOT NULL OR `totp_new` IS NOT NULL;
