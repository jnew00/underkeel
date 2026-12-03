CREATE TABLE `coin_mints` (
	`coin_id` text PRIMARY KEY NOT NULL,
	`mint` text NOT NULL,
	`name` text NOT NULL,
	`symbol` text NOT NULL,
	`listed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coin_mints_mint_idx` ON `coin_mints` (`mint`);