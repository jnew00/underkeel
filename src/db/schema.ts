// Tables from the PRD (Architecture > Tables), on Cloudflare D1 (SQLite).
// Written by the hourly snapshot job (R8); the token page reads the API directly.
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const tokens = sqliteTable("tokens", {
  coinId: text("coin_id").primaryKey(),
  solanaMint: text("solana_mint").unique(),
  name: text("name").notNull(),
  symbol: text("symbol").notNull(),
  onWatchlist: integer("on_watchlist", { mode: "boolean" }).notNull().default(false),
});

export const venues = sqliteTable("venues", {
  /** market.identifier for exchanges and DEXs; pool address once pools are mapped. */
  id: text("id").primaryKey(),
  type: text("type", { enum: ["exchange", "solana_dex", "solana_pool"] }).notNull(),
  name: text("name").notNull(),
});

/** One row per token, venue and hourly run. Raw figures only: trust is recomputed when read. */
export const depthSnapshots = sqliteTable(
  "depth_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    coinId: text("coin_id").notNull().references(() => tokens.coinId),
    venueId: text("venue_id").notNull().references(() => venues.id),
    takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull(),
    sellDepthUsd: real("sell_depth_usd").notNull(),
    volumeUsd: real("volume_usd").notNull(),
    spreadPct: real("spread_pct"),
    method: text("method", { enum: ["reported", "estimated", "quoted"] }).notNull(),
  },
  (t) => [index("depth_snapshots_coin_taken_idx").on(t.coinId, t.takenAt)],
);

/** One row per hourly run, so gaps and failures are visible without scanning snapshots. */
export const snapshotRuns = sqliteTable("snapshot_runs", {
  takenAt: integer("taken_at", { mode: "timestamp_ms" }).primaryKey(),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }).notNull(),
  tokensOk: integer("tokens_ok").notNull(),
  /** JSON array of coin IDs that failed, with the HTTP status. */
  failed: text("failed").notNull(),
  calls: integer("calls").notNull(),
  rows: integer("rows").notNull(),
});

/** Every CoinGecko coin with a Solana address, from /coins/list?include_platform=true; replaced daily. Search (R1) reads it. */
export const coinMints = sqliteTable(
  "coin_mints",
  {
    coinId: text("coin_id").primaryKey(),
    mint: text("mint").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    listedAt: integer("listed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("coin_mints_mint_idx").on(t.mint)],
);

/** Jupiter cross-check of a Solana pool's ±2% sell depth for one coin (R7). One row per coin, pool and check. */
export const poolChecks = sqliteTable(
  "pool_checks",
  {
    poolAddress: text("pool_address").notNull(),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull(),
    coinId: text("coin_id").notNull(),
    quoteMint: text("quote_mint").notNull(),
    /** CoinGecko's depth for the pool when checked. */
    reportedUsd: real("reported_usd").notNull(),
    /** Depth found from Jupiter quotes; null unless status is ok. */
    jupiterUsd: real("jupiter_usd"),
    status: text("status", { enum: ["ok", "other_route", "no_route", "unconverged", "no_label", "error"] }).notNull(),
    quotes: integer("quotes").notNull(),
  },
  (t) => [primaryKey({ columns: [t.coinId, t.poolAddress, t.checkedAt] }), index("pool_checks_coin_idx").on(t.coinId, t.checkedAt)],
);

/** The universe rule's verdict per coin (src/lib/universe.ts), so the daily leaderboard reads each coin's details once a month. */
export const coinClass = sqliteTable("coin_class", {
  coinId: text("coin_id").primaryKey(),
  mint: text("mint"),
  /** Why the coin is outside the universe; null when it is in. */
  excluded: text("excluded"),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull(),
});

/** One row per daily leaderboard run (R9). */
export const leaderboardRuns = sqliteTable("leaderboard_runs", {
  takenAt: integer("taken_at", { mode: "timestamp_ms" }).primaryKey(),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }).notNull(),
  ranked: integer("ranked").notNull(),
  /** JSON array of { coinId, name, reason } for coins passed over. */
  skipped: text("skipped").notNull(),
  calls: integer("calls").notNull(),
});

/** One row per coin per run: a LeaderboardEntry (src/lib/api.ts) as JSON, scored with the Jupiter checks of the time. */
export const leaderboardEntries = sqliteTable(
  "leaderboard_entries",
  {
    takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull(),
    coinId: text("coin_id").notNull(),
    entry: text("entry").notNull(),
  },
  (t) => [primaryKey({ columns: [t.takenAt, t.coinId] })],
);

/** CoinGecko calls sent by the Worker in each clock hour (hours since 1970), crons included, for the call budget (src/worker/budget.ts). */
export const callBudget = sqliteTable("call_budget", {
  hour: integer("hour").primaryKey(),
  calls: integer("calls").notNull(),
});

/** The latest thinnest-hour report (GET /api/thinnest) as JSON, computed after each hourly snapshot. One row, id 1. */
export const thinnestReports = sqliteTable("thinnest_reports", {
  id: integer("id").primaryKey(),
  computedAt: integer("computed_at", { mode: "timestamp_ms" }).notNull(),
  report: text("report").notNull(),
});
