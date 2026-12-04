CREATE TABLE `coin_class` (
	`coin_id` text PRIMARY KEY NOT NULL,
	`mint` text,
	`excluded` text,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `leaderboard_entries` (
	`taken_at` integer NOT NULL,
	`coin_id` text NOT NULL,
	`entry` text NOT NULL,
	PRIMARY KEY(`taken_at`, `coin_id`)
);
--> statement-breakpoint
CREATE TABLE `leaderboard_runs` (
	`taken_at` integer PRIMARY KEY NOT NULL,
	`finished_at` integer NOT NULL,
	`ranked` integer NOT NULL,
	`skipped` text NOT NULL,
	`calls` integer NOT NULL
);
