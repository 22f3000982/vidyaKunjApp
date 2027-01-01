CREATE TABLE `lessons` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` integer NOT NULL,
	`day` integer NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`subject` text NOT NULL,
	`room` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lesson_batch` ON `lessons` (`batch_id`);--> statement-breakpoint
CREATE INDEX `lesson_day` ON `lessons` (`day`);--> statement-breakpoint
CREATE TABLE `marks` (
	`paper_id` integer NOT NULL,
	`student_id` integer NOT NULL,
	`marks` integer,
	PRIMARY KEY(`paper_id`, `student_id`),
	FOREIGN KEY (`paper_id`) REFERENCES `papers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mark_student` ON `marks` (`student_id`);--> statement-breakpoint
CREATE TABLE `papers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`test_id` integer NOT NULL,
	`subject` text NOT NULL,
	`out_of` integer NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `paper_test` ON `papers` (`test_id`);--> statement-breakpoint
CREATE TABLE `results` (
	`test_id` integer NOT NULL,
	`student_id` integer NOT NULL,
	`marks` integer,
	`rank` integer,
	PRIMARY KEY(`test_id`, `student_id`),
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `result_student` ON `results` (`student_id`);--> statement-breakpoint
CREATE INDEX `result_rank` ON `results` (`test_id`,`rank`);--> statement-breakpoint
CREATE TABLE `test_batches` (
	`test_id` integer NOT NULL,
	`batch_id` integer NOT NULL,
	PRIMARY KEY(`test_id`, `batch_id`),
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `test_batch` ON `test_batches` (`batch_id`);--> statement-breakpoint
CREATE TABLE `tests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`name` text NOT NULL,
	`held_on` text NOT NULL,
	`staff_id` integer NOT NULL,
	`published_at` text,
	`out_of` integer NOT NULL,
	`takers` integer,
	`average` integer,
	`highest` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `academic_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `test_day` ON `tests` (`held_on`);