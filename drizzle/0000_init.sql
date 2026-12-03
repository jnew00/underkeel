CREATE TABLE `depth_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`coin_id` text NOT NULL,
	`venue_id` text NOT NULL,
	`taken_at` integer NOT NULL,
	`sell_depth_usd` real NOT NULL,
	`volume_usd` real NOT NULL,
	`spread_pct` real,
	`method` text NOT NULL,
	FOREIGN KEY (`coin_id`) REFERENCES `tokens`(`coin_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`venue_id`) REFERENCES `venues`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `depth_snapshots_coin_taken_idx` ON `depth_snapshots` (`coin_id`,`taken_at`);--> statement-breakpoint
CREATE TABLE `snapshot_runs` (
	`taken_at` integer PRIMARY KEY NOT NULL,
	`finished_at` integer NOT NULL,
	`tokens_ok` integer NOT NULL,
	`failed` text NOT NULL,
	`calls` integer NOT NULL,
	`rows` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tokens` (
	`coin_id` text PRIMARY KEY NOT NULL,
	`solana_mint` text,
	`name` text NOT NULL,
	`symbol` text NOT NULL,
	`on_watchlist` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tokens_solana_mint_unique` ON `tokens` (`solana_mint`);--> statement-breakpoint
CREATE TABLE `venues` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL
);
