CREATE TABLE `call_budget` (
	`hour` integer PRIMARY KEY NOT NULL,
	`calls` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `thinnest_reports` (
	`id` integer PRIMARY KEY NOT NULL,
	`computed_at` integer NOT NULL,
	`report` text NOT NULL
);
