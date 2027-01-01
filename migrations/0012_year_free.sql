DROP INDEX `charge_once`;--> statement-breakpoint
DROP INDEX `batch_code`;--> statement-breakpoint
ALTER TABLE `batches` ADD `finished_on` text;--> statement-breakpoint
CREATE UNIQUE INDEX `batch_code` ON `batches` (`session_id`,`code`) WHERE active = 1;--> statement-breakpoint
-- The app has no yearly switch any more: batches start and finish on their own days.
UPDATE `academic_sessions` SET `starts_on` = '2015-04-01', `ends_on` = '2099-03-31' WHERE `current` = 1;
