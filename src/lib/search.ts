// Token search (R1): pure helpers shared by the Worker, the browser and tests.
import type { SearchHit } from "./api.ts";
import type { CoinListEntry, SearchCoin, TokenInfo } from "./coingecko/types.ts";
import { cleanLabel } from "./format.ts";

/** Base58, 32 to 44 characters: the shape of a Solana address (mint or wallet). */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const MAX_QUERY = 100;

export interface SolanaCoin {
  id: string;
  mint: string;
  name: string;
  symbol: string;
}

/** Coins from /coins/list?include_platform=true that have a Solana address. */
export function solanaCoins(list: CoinListEntry[]): SolanaCoin[] {
  return list.flatMap((c) => (c.platforms?.solana ? [{ id: c.id, mint: c.platforms.solana, name: c.name, symbol: c.symbol }] : []));
}

/**
 * Keeps the /search coins that have a Solana mint, in CoinGecko's order (market cap).
 * best is the first whose ticker or name equals the query, ignoring case, so a shared
 * ticker such as TRUMP goes to the largest coin.
 */
export function rankSearch(query: string, coins: SearchCoin[], mintOf: Map<string, string>) {
  const q = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  for (const c of coins) {
    const mint = mintOf.get(c.id);
    if (mint) hits.push({ id: c.id, name: c.name, symbol: c.symbol, marketCapRank: c.market_cap_rank, mint });
  }
  const best = hits.find((h) => h.symbol.toLowerCase() === q || h.name.toLowerCase() === q)?.id ?? null;
  return { hits, best };
}

/** The coin behind a mint, from the onchain token info. A token with no CoinGecko coin page opens by its mint. */
export function hitFromTokenInfo(info: TokenInfo): SearchHit {
  const a = info.data.attributes;
  return { id: a.coingecko_coin_id ?? a.address, name: cleanLabel(a.name), symbol: cleanLabel(a.symbol, 20), marketCapRank: null, mint: a.address };
}
