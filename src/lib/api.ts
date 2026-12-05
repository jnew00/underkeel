import type { VenueType } from "./method/classify.ts";
import type { DependenceLabel } from "./method/dependence.ts";
import type { DepthView, VenueMap } from "./method/venues.ts";

/** Body of GET /api/token/:id. The browser derives views, scores and knock-outs from `map`. */
export type TokenReport =
  | {
      ok: true;
      map: VenueMap;
      fetchedAt: string;
      pagesRead: number;
      hitPageCap: boolean;
      checks?: PoolCheckView[];
      symbol?: string;
      /** The token's Solana mint, when known: the browser quotes a sale of it on Jupiter. */
      mint?: string;
      /** CoinGecko's pools lookup failed (its HTTP status, 0 for network): pools are listed by pair, without addresses or checks. */
      poolsFailed?: number;
    }
  /** `budget`: refused because the site's CoinGecko call budget is spent (HTTP 503), not an error from CoinGecko. */
  | { ok: false; status: number; budget?: true };

/** One Jupiter cross-check of a pool (R7). TokenReport.checks lists the last 48 hours, newest first. */
export interface PoolCheckView {
  pool: string;
  checkedAt: string;
  reportedUsd: number;
  jupiterUsd: number | null;
  status: "ok" | "other_route" | "no_route" | "unconverged" | "no_label" | "error";
}

// CoinGecko coin IDs: lowercase letters, digits, hyphens, and a few underscores (dash_eats).
export const COIN_ID = /^[a-z0-9_-]{1,100}$/;

export interface SearchHit {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  mint: string;
}

/** GET /api/search?q=. best is the coin to open directly, when the query names one. */
export type SearchResult =
  | { ok: true; query: string; hits: SearchHit[]; best: string | null }
  | { ok: false; status: number; budget?: true };

export interface WalletHolding {
  /** The CoinGecko coin ID, or the mint when `unlisted`. Either opens /token/:id. */
  coinId: string;
  mint: string;
  name: string;
  symbol: string;
  valueUsd: number | null;
  /** The balance in the token's smallest unit, for a Jupiter quote of the whole holding. */
  balanceRaw: string;
  /** No CoinGecko coin page: the map is the token's Solana pools alone. */
  unlisted?: boolean;
  /** Venue map without its excluded tickers; null when CoinGecko returned an error for the coin. */
  map: VenueMap | null;
  /** The ticker page cap was reached, so depth totals may be incomplete. */
  partial: boolean;
}

/** GET /api/wallet/:address. Holdings with a CoinGecko coin are ranked, the largest first up to a limit. */
export type WalletReport =
  | {
      ok: true;
      address: string;
      fetchedAt: string;
      holdings: WalletHolding[];
      /** Holdings worth $1 or more that are not assessed: no coin and no pool against SOL, USDC or USDT, or past a limit. */
      unranked: { mint: string; name: string; symbol: string; valueUsd: number | null; balanceRaw: string; reason: "no_coin" | "limit" }[];
      /** Smaller holdings worth $1 or more that were not read (past the pages fetched). */
      unread: number;
    }
  | { ok: false; status: number; budget?: true };

/** A venue as the strip draws it. The leaderboard groups venues under 2% of depth into one per type. */
export interface StripVenue {
  id: string;
  name: string;
  type: VenueType;
  sellDepthUsd: number;
}

/** A coin's standing in one depth view: its largest venue and what is left without it. */
export interface LeaderView {
  venueCount: number;
  totalUsd: number;
  score: number;
  label: DependenceLabel;
  top: { id: string; name: string; type: VenueType };
  topShare: number;
  survivingUsd: number;
  strip: StripVenue[];
  /** Counted view: the share of the depth that is pool estimates (not measured through Jupiter, not an exchange's book). Absent on runs before 5 Dec. */
  estimatedShare?: number;
}

export interface LeaderboardEntry {
  coinId: string;
  name: string;
  symbol: string;
  mint: string;
  marketCapRank: number | null;
  marketCapUsd: number | null;
  /** The ticker page cap was reached, so depth totals may be incomplete. */
  partial: boolean;
  /** Null for a view with no depth. */
  views: Record<DepthView, LeaderView | null>;
}

/** GET /api/leaderboard: the latest daily run (R9). The browser ranks `entries` for the chosen view. */
export type LeaderboardReport =
  | {
      ok: true;
      takenAt: string;
      rule: string;
      entries: LeaderboardEntry[];
      /** Coins passed over on the way down the market cap list, and why. */
      skipped: { coinId: string; name: string; reason: string }[];
    }
  | { ok: false; status: number };

/** GET /api/thinnest: each watchlist coin's thinnest hour of counted depth in the last THINNEST_DAYS, against its latest hour. */
export type ThinnestReport =
  | { ok: true; days: number; coins: Record<string, { usd: number; at: string; latestUsd: number }> }
  | { ok: false; status: number };

/** One venue's depth over time in one view: the mean of the hourly snapshots in each step; null where no snapshot was read. */
export interface HistorySeries {
  id: string;
  name: string;
  type: VenueType;
  depth: (number | null)[];
}

/** A venue that vanished from the reported venues (gone) or came back (back), at the first snapshot it changed. */
export interface VenueEvent {
  at: string;
  kind: "gone" | "back";
  venueId: string;
  name: string;
  type: VenueType;
  /** Reported depth at the snapshot before it went, or when it came back, and its share of that snapshot's total. */
  depthUsd: number;
  share: number;
}

/** GET /api/history/:id (R12): the watchlist's hourly snapshots (R8), scored per hour as on the token page. */
export type HistoryReport =
  | {
      ok: true;
      coinId: string;
      /** Hourly snapshots in the window, and how many hours each step covers. */
      snapshots: number;
      stepHours: number;
      /** Start of each step. */
      times: string[];
      views: Record<DepthView, HistorySeries[]>;
      events: VenueEvent[];
    }
  | { ok: false; status: number };
