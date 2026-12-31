CREATE TABLE `academic_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text NOT NULL,
	`current` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_name` ON `academic_sessions` (`name`);--> statement-breakpoint
CREATE TABLE `audit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` integer,
	`detail` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_entity` ON `audit` (`entity`,`entity_id`);--> statement-breakpoint
CREATE TABLE `batch_subjects` (
	`batch_id` integer NOT NULL,
	`subject` text NOT NULL,
	`teacher_id` integer,
	PRIMARY KEY(`batch_id`, `subject`),
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `subject_teacher` ON `batch_subjects` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`code` text NOT NULL,
	`class_name` text DEFAULT '' NOT NULL,
	`seats` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `academic_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `batch_code` ON `batches` (`session_id`,`code`);--> statement-breakpoint
CREATE TABLE `enrolments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`batch_id` integer NOT NULL,
	`start_on` text NOT NULL,
	`end_on` text,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `enrol_student` ON `enrolments` (`student_id`);--> statement-breakpoint
CREATE INDEX `enrol_batch` ON `enrolments` (`batch_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `enrol_open` ON `enrolments` (`student_id`,`batch_id`) WHERE end_on is null;--> statement-breakpoint
CREATE TABLE `fee_plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`session_id` integer NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	`first_month` integer NOT NULL,
	`admission` integer NOT NULL,
	`test` integer NOT NULL,
	`start_on` text NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`) REFERENCES `academic_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fee_student_session` ON `fee_plans` (`student_id`,`session_id`);--> statement-breakpoint
CREATE TABLE `files` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `file_kind` ON `files` (`student_id`,`kind`);--> statement-breakpoint
CREATE TABLE `login_tries` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `logins` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`staff_id` integer,
	`student_id` integer,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `login_staff` ON `logins` (`staff_id`);--> statement-breakpoint
CREATE INDEX `login_student` ON `logins` (`student_id`);--> statement-breakpoint
CREATE TABLE `staff` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`role` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`mobile` text DEFAULT '' NOT NULL,
	`subjects` text DEFAULT '' NOT NULL,
	`pay_type` text DEFAULT 'month' NOT NULL,
	`pay_amount` integer DEFAULT 0 NOT NULL,
	`salt` text NOT NULL,
	`pass_hash` text NOT NULL,
	`must_change` integer DEFAULT true NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_email` ON `staff` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_owner` ON `staff` (`role`) WHERE role = 'owner';--> statement-breakpoint
CREATE TABLE `students` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`booklet` text,
	`name` text NOT NULL,
	`father` text NOT NULL,
	`mother` text DEFAULT '' NOT NULL,
	`dob` text NOT NULL,
	`mobile` text NOT NULL,
	`mobile2` text DEFAULT '' NOT NULL,
	`email` text,
	`aadhaar_enc` text,
	`aadhaar_hash` text,
	`address` text DEFAULT '' NOT NULL,
	`school` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`left_on` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_email` ON `students` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `student_aadhaar` ON `students` (`aadhaar_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `student_booklet` ON `students` (`booklet`);--> statement-breakpoint
CREATE INDEX `student_name` ON `students` (`name`);