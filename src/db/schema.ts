// Tables from the PRD (Architecture > Tables). Used by the snapshot job (R8);
// the token page reads the API directly and does not touch the database yet.
import { bigserial, boolean, doublePrecision, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const tokens = pgTable("tokens", {
  coinId: text("coin_id").primaryKey(),
  solanaMint: text("solana_mint").unique(),
  name: text("name").notNull(),
  symbol: text("symbol").notNull(),
  onWatchlist: boolean("on_watchlist").notNull().default(false),
});

export const venues = pgTable("venues", {
  /** market.identifier for exchanges and DEXs; pool address once pools are mapped. */
  id: text("id").primaryKey(),
  type: text("type", { enum: ["exchange", "solana_dex", "solana_pool"] }).notNull(),
  name: text("name").notNull(),
  dex: text("dex"),
  poolAddress: text("pool_address"),
});

export const depthSnapshots = pgTable(
  "depth_snapshots",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    coinId: text("coin_id").notNull().references(() => tokens.coinId),
    venueId: text("venue_id").notNull().references(() => venues.id),
    takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
    sellDepthUsd: doublePrecision("sell_depth_usd"),
    buyDepthUsd: doublePrecision("buy_depth_usd"),
    spreadPct: doublePrecision("spread_pct"),
    volumeUsd: doublePrecision("volume_usd"),
    method: text("method", { enum: ["reported", "estimated", "quoted"] }).notNull(),
    flags: text("flags").array().notNull().default([]),
  },
  (t) => [index("depth_snapshots_coin_taken_idx").on(t.coinId, t.takenAt)],
);
