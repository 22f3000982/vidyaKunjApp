CREATE TABLE `salaries` (
	`staff_id` integer NOT NULL,
	`month` text NOT NULL,
	`type` text NOT NULL,
	`rate` integer NOT NULL,
	`lectures` integer,
	`amount` integer,
	`extra` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`staff_id`, `month`),
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "salary_sums" CHECK(amount is null or (amount >= 0 and amount + extra >= 0))
);
--> statement-breakpoint
CREATE TABLE `spends` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`spent_on` text NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`teacher_id` integer,
	`month` text,
	`amount` integer NOT NULL,
	`method` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`token` text NOT NULL,
	`staff_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	`cancelled_at` text,
	`cancelled_by` integer,
	`cancel_reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cancelled_by`) REFERENCES `staff`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "spend_right" CHECK(amount > 0 and (kind = 'expense') = (teacher_id is null) and (kind = 'expense') = (month is null))
);
--> statement-breakpoint
CREATE INDEX `spend_day` ON `spends` (`spent_on`);--> statement-breakpoint
CREATE INDEX `spend_teacher` ON `spends` (`teacher_id`,`month`);--> statement-breakpoint
CREATE UNIQUE INDEX `spend_token` ON `spends` (`token`);