CREATE TABLE `pool_checks` (
	`pool_address` text NOT NULL,
	`checked_at` integer NOT NULL,
	`coin_id` text NOT NULL,
	`quote_mint` text NOT NULL,
	`reported_usd` real NOT NULL,
	`jupiter_usd` real,
	`status` text NOT NULL,
	`quotes` integer NOT NULL,
	PRIMARY KEY(`pool_address`, `checked_at`)
);
--> statement-breakpoint
CREATE INDEX `pool_checks_coin_idx` ON `pool_checks` (`coin_id`,`checked_at`);