ALTER TABLE `staff` ADD `totp` text;--> statement-breakpoint
ALTER TABLE `staff` ADD `totp_new` text;--> statement-breakpoint
ALTER TABLE `staff` ADD `totp_last` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `staff` ADD `recovery` text DEFAULT '[]' NOT NULL;