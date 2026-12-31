CREATE TABLE `charges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`session_id` integer NOT NULL,
	`kind` text NOT NULL,
	`month` text,
	`title` text DEFAULT '' NOT NULL,
	`due_on` text NOT NULL,
	`amount` integer NOT NULL,
	`waived` integer DEFAULT 0 NOT NULL,
	`paid` integer DEFAULT 0 NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`) REFERENCES `academic_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "charge_sums" CHECK(amount >= 0 and waived >= 0 and paid >= 0 and waived + paid <= amount)
);
--> statement-breakpoint
CREATE INDEX `charge_student` ON `charges` (`student_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `charge_month` ON `charges` (`student_id`,`month`) WHERE kind = 'month';--> statement-breakpoint
CREATE UNIQUE INDEX `charge_once` ON `charges` (`student_id`,`session_id`,`kind`) WHERE kind in ('admission', 'test');--> statement-breakpoint
CREATE INDEX `charge_open` ON `charges` (`due_on`,`student_id`) WHERE amount > waived + paid;--> statement-breakpoint
CREATE TABLE `fee_changes` (
	`plan_id` integer NOT NULL,
	`from_month` text NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`plan_id`, `from_month`),
	FOREIGN KEY (`plan_id`) REFERENCES `fee_plans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payment_lines` (
	`payment_id` integer NOT NULL,
	`charge_id` integer NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`payment_id`, `charge_id`),
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`charge_id`) REFERENCES `charges`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `line_charge` ON `payment_lines` (`charge_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`paid_on` text NOT NULL,
	`method` text NOT NULL,
	`amount` integer NOT NULL,
	`receipt` integer,
	`book` text,
	`batch` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`refund_of` integer,
	`imported` integer DEFAULT false NOT NULL,
	`token` text NOT NULL,
	`staff_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	`cancelled_at` text,
	`cancelled_by` integer,
	`cancel_reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cancelled_by`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `pay_student` ON `payments` (`student_id`);--> statement-breakpoint
CREATE INDEX `pay_day` ON `payments` (`paid_on`);--> statement-breakpoint
CREATE INDEX `pay_book` ON `payments` (`book`,`receipt`);--> statement-breakpoint
CREATE UNIQUE INDEX `pay_token` ON `payments` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `pay_receipt` ON `payments` (`book`,`receipt`) WHERE cancelled_at is null and receipt is not null;--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `fee_plans` ADD `fee_from` text DEFAULT '' NOT NULL;