PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_pool_checks` (
	`pool_address` text NOT NULL,
	`checked_at` integer NOT NULL,
	`coin_id` text NOT NULL,
	`quote_mint` text NOT NULL,
	`reported_usd` real NOT NULL,
	`jupiter_usd` real,
	`status` text NOT NULL,
	`quotes` integer NOT NULL,
	PRIMARY KEY(`coin_id`, `pool_address`, `checked_at`)
);
--> statement-breakpoint
INSERT INTO `__new_pool_checks`("pool_address", "checked_at", "coin_id", "quote_mint", "reported_usd", "jupiter_usd", "status", "quotes") SELECT "pool_address", "checked_at", "coin_id", "quote_mint", "reported_usd", "jupiter_usd", "status", "quotes" FROM `pool_checks`;--> statement-breakpoint
DROP TABLE `pool_checks`;--> statement-breakpoint
ALTER TABLE `__new_pool_checks` RENAME TO `pool_checks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `pool_checks_coin_idx` ON `pool_checks` (`coin_id`,`checked_at`);