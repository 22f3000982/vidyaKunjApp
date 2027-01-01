CREATE TABLE `omr_sheets` (
	`test_id` integer NOT NULL,
	`key` text NOT NULL,
	`roll` integer,
	`name` text NOT NULL,
	`marks` integer NOT NULL,
	`student_id` integer,
	`state` text NOT NULL,
	`why` text NOT NULL,
	`hand` integer NOT NULL,
	PRIMARY KEY(`test_id`, `key`),
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `students` ADD `roll` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Students already in the app keep the number they were shown.
UPDATE `students` SET `roll` = 100 + `id`;--> statement-breakpoint
CREATE UNIQUE INDEX `student_roll` ON `students` (`roll`);--> statement-breakpoint
ALTER TABLE `tests` ADD `omr_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `test_omr` ON `tests` (`omr_id`);