// Which coins count as Solana tokens for the watchlist (R8) and the leaderboard (R9):
// coins in CoinGecko's Solana Ecosystem category, by market cap, whose home platform is
// Solana; not stablecoins or other USD tokens, staking or LP tokens, bridged, wrapped or
// tokenized assets. Server-side only (the queries are sent with the API key).

export const UNIVERSE_RULE =
  "Solana Ecosystem coins by market cap whose home platform is Solana; not stablecoins or USD tokens, staking or LP tokens, bridged, wrapped or tokenized assets";

const EXCLUDED_CATEGORIES = new Set([
  "stablecoins",
  "yield-bearing-stablecoins",
  "bridged-tokens",
  "bridged-stablecoins",
  // Not "liquid-staking": that protocol category also holds governance tokens such as JTO.
  "liquid-staking-tokens",
  "liquid-restaking-tokens",
  "lp-tokens",
  "tokenized-products",
  "tokenized-stock",
  "tokenized-btc",
  "tokenized-gold",
  "xstocks-ecosystem",
]);

/** A row of /coins/markets. */
export interface MarketRow {
  id: string;
  symbol: string;
  name: string;
  market_cap: number | null;
  market_cap_rank: number | null;
}

/** The fields of /coins/{id} the rule reads. */
export interface CoinDetail {
  asset_platform_id: string | null;
  platforms: Record<string, string>;
  categories_details?: { id: string; name: string }[];
}

export const MARKETS_PER_PAGE = 250;

export const marketsQuery = (page: number) =>
  new URLSearchParams({
    vs_currency: "usd",
    category: "solana-ecosystem",
    order: "market_cap_desc",
    per_page: String(MARKETS_PER_PAGE),
    page: String(page),
  });

export const detailQuery = () =>
  new URLSearchParams({
    localization: "false",
    tickers: "false",
    market_data: "false",
    community_data: "false",
    developer_data: "false",
    sparkline: "false",
    include_categories_details: "true",
  });

/** Exclusions read from the name alone, before spending a call on the coin's details. */
export function excludedByName(name: string): string | null {
  if (/^wrapped /i.test(name)) return "wrapped asset";
  if (/\bUSD/i.test(name)) return "USD token";
  return null;
}

/** The coin's Solana mint when it is in the universe, else why it is not. */
export function classifyCoin(detail: CoinDetail): { mint: string; excluded: null } | { mint: string | null; excluded: string } {
  const mint = detail.platforms?.solana || null;
  if (detail.asset_platform_id !== "solana" || !mint) {
    return { mint, excluded: `home platform is ${detail.asset_platform_id ?? "its own chain"}` };
  }
  const category = detail.categories_details?.find((d) => EXCLUDED_CATEGORIES.has(d.id));
  if (category) return { mint, excluded: `category ${category.id}` };
  return { mint, excluded: null };
}
