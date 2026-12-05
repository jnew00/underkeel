import type { TokenReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError, type CgOptions } from "../lib/coingecko/client.ts";
import { poolsPath, poolsWithNames, toPools, type PoolInfo } from "../lib/coingecko/pools.ts";
import { fetchAllTickers, MAX_TICKER_PAGES, tickersQuery } from "../lib/coingecko/tickers.ts";
import type { PoolsResponse, TickersPage } from "../lib/coingecko/types.ts";
import { cleanLabel } from "../lib/format.ts";
import { buildVenueMap, poolsVenueMap } from "../lib/method/venues.ts";

// CoinGecko refreshes tickers about once a minute, so keep reports for 60 s.
// Per isolate only: the Cache API does nothing on *.workers.dev. Only settled
// reports are kept, because Workers cannot share a pending fetch across requests.
const TTL_MS = 60_000;
const MAX_ENTRIES = 200;
const memo = new Map<string, { at: number; report: TokenReport & { ok: true } }>();
// Coin IDs and mints CoinGecko answered 404 for, kept as long, so asking again costs no call.
const misses = new Map<string, number>();

const fresh = (at: number | undefined) => at !== undefined && Date.now() - at < TTL_MS;
function keep<V>(m: Map<string, V>, k: string, v: V) {
  m.delete(k);
  m.set(k, v);
  if (m.size > MAX_ENTRIES) m.delete(m.keys().next().value!);
}

export interface ReportOptions extends CgOptions {
  /** Ticker pages to read at most. The wallet reads fewer: a stablecoin fills all ten, in sequence. */
  maxPages?: number;
}

/** Tickers (1-2 calls) and, when the mint is known, the coin's Solana pools (1 call) in parallel. */
export async function tokenReport(key: string, coinId: string, mint: string | null, opts: ReportOptions = {}): Promise<TokenReport> {
  const maxPages = opts.maxPages ?? MAX_TICKER_PAGES;
  // Keyed by the mint too: a report read without one has no pool addresses. A report cut short at
  // fewer pages than the full cap is kept apart, so the token page never shows it.
  const full = `${coinId}|${mint ?? ""}`;
  const k = maxPages < MAX_TICKER_PAGES ? `${full}|${maxPages}` : full;
  const hit = [memo.get(full), memo.get(k)].find((h) => h && fresh(h.at));
  if (hit) return hit.report;
  if (fresh(misses.get(coinId))) return { ok: false, status: 404 };

  let report: TokenReport & { ok: true };
  try {
    const [all, pools] = await Promise.all([
      fetchAllTickers(coinId, (id, page) => cgGet<TickersPage>(key, `/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page), opts), maxPages),
      mint ? fetchPools(key, mint, opts) : ({ ok: true, pools: [] } as PoolsRead),
    ]);
    report = {
      ok: true,
      map: buildVenueMap(coinId, all.name, all.tickers, pools.ok ? pools.pools : []),
      fetchedAt: new Date().toISOString(),
      pagesRead: all.pagesRead,
      hitPageCap: all.hitPageCap,
      ...(mint ? { mint } : {}),
      ...(pools.ok ? {} : { poolsFailed: pools.status }),
    };
  } catch (e) {
    const status = e instanceof CoinGeckoError ? e.status : 0;
    if (status === 404) keep(misses, coinId, Date.now());
    return { ok: false, status };
  }

  // A report whose pools lookup failed is served to this request only.
  // One that read every page is the full report, whatever the cap asked for.
  if (report.poolsFailed === undefined) keep(memo, report.hitPageCap ? k : full, { at: Date.now(), report });
  return report;
}

/**
 * A token with no CoinGecko coin page, from its Solana pools alone (1 call). 404 when it has no
 * pool against SOL, USDC or USDT. `coinId` is set when the pools name a coin after all (listed
 * since coin_mints was last refreshed), so the caller can read that coin instead.
 */
export async function unlistedReport(key: string, mint: string, opts: CgOptions = {}): Promise<TokenReport | { ok: false; status: 0; coinId: string }> {
  const hit = memo.get(mint);
  if (hit && fresh(hit.at)) return hit.report;
  if (fresh(misses.get(mint))) return { ok: false, status: 404 };
  let res: PoolsResponse;
  try {
    res = await cgGet<PoolsResponse>(key, poolsPath(mint), poolsWithNames(), opts);
  } catch (e) {
    const status = e instanceof CoinGeckoError ? e.status : 0;
    if (status === 404) keep(misses, mint, Date.now());
    return { ok: false, status };
  }
  const token = res.included?.find((i) => i.type === "token" && i.attributes.address === mint)?.attributes;
  if (token?.coingecko_coin_id) return { ok: false, status: 0, coinId: token.coingecko_coin_id };
  // The name and symbol are on-chain metadata, which anyone can set.
  const name = cleanLabel(token?.name);
  const map = poolsVenueMap(mint, name || `${mint.slice(0, 4)}…${mint.slice(-4)}`, toPools(res));
  if (map.venues.length === 0) {
    keep(misses, mint, Date.now());
    return { ok: false, status: 404 };
  }
  const report = { ok: true as const, map, fetchedAt: new Date().toISOString(), pagesRead: 0, hitPageCap: false, symbol: cleanLabel(token?.symbol, 20) || undefined, mint };
  keep(memo, mint, { at: Date.now(), report });
  return report;
}

export type PoolsRead = { ok: true; pools: PoolInfo[] } | { ok: false; status: number };

/**
 * The coin's Solana pools, or the failure (HTTP status, 0 for network) kept apart from "no pools"
 * (a 404: GeckoTerminal has no such token). Without pools the DEX tickers are still listed one by
 * one, only without addresses or Jupiter checks.
 */
export async function fetchPools(key: string, mint: string, opts: CgOptions = {}): Promise<PoolsRead> {
  try {
    return { ok: true, pools: toPools(await cgGet<PoolsResponse>(key, poolsPath(mint), undefined, opts)) };
  } catch (e) {
    if (e instanceof CoinGeckoError && e.status === 404) return { ok: true, pools: [] };
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }
}
