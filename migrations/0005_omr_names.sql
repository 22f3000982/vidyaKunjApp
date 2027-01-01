CREATE TABLE `omr_names` (
	`key` text NOT NULL,
	`student_id` integer NOT NULL,
	PRIMARY KEY(`student_id`, `key`),
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
