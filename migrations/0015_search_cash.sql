CREATE TABLE `cash_counts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`opening` integer NOT NULL,
	`expected` integer NOT NULL,
	`counted` integer NOT NULL,
	`handed` integer DEFAULT 0 NOT NULL,
	`total` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`staff_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cash_sums" CHECK(counted >= 0 and handed >= 0 and handed <= counted)
);
--> statement-breakpoint
CREATE INDEX `cash_day` ON `cash_counts` (`day`);--> statement-breakpoint
ALTER TABLE `students` ADD `sound` text;--> statement-breakpoint
CREATE INDEX `student_mobile` ON `students` (`mobile`);--> statement-breakpoint
CREATE INDEX `student_dob` ON `students` (`dob`);--> statement-breakpoint
-- A count of the cash box stays as it was written. Counting again adds a new line.
CREATE TRIGGER cash_locked BEFORE UPDATE ON cash_counts BEGIN SELECT RAISE(ABORT, 'counts cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER cash_kept BEFORE DELETE ON cash_counts BEGIN SELECT RAISE(ABORT, 'counts cannot be removed'); END;
