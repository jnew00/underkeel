import type { VenueMap } from "./method/venues.ts";

/** Body of GET /api/token/:id. The browser derives views, scores and knock-outs from `map`. */
export type TokenReport =
  | { ok: true; map: VenueMap; fetchedAt: string; pagesRead: number; hitPageCap: boolean; checks?: PoolCheckView[] }
  | { ok: false; status: number };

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
  | { ok: false; status: number };

export interface WalletHolding {
  coinId: string;
  mint: string;
  name: string;
  symbol: string;
  valueUsd: number | null;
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
      /** Holdings worth $1 or more that are not ranked: no CoinGecko coin, or past the limit. */
      unranked: { mint: string; name: string; symbol: string; valueUsd: number | null; reason: "no_coin" | "limit" }[];
      /** Smaller holdings worth $1 or more that were not read (past the pages fetched). */
      unread: number;
    }
  | { ok: false; status: number };
