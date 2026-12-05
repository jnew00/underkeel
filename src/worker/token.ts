import type { TokenReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import { poolsPath, poolsWithNames, toPools, type PoolInfo } from "../lib/coingecko/pools.ts";
import { fetchAllTickers, tickersQuery } from "../lib/coingecko/tickers.ts";
import type { PoolsResponse, TickersPage } from "../lib/coingecko/types.ts";
import { buildVenueMap, poolsVenueMap } from "../lib/method/venues.ts";

// CoinGecko refreshes tickers about once a minute, so keep reports for 60 s.
// Per isolate only: the Cache API does nothing on *.workers.dev. Only settled
// reports are kept, because Workers cannot share a pending fetch across requests.
const TTL_MS = 60_000;
const MAX_ENTRIES = 200;
const memo = new Map<string, { at: number; report: TokenReport & { ok: true } }>();

/** Tickers (1-2 calls) and, when the mint is known, the coin's Solana pools (1 call) in parallel. */
export async function tokenReport(key: string, coinId: string, mint: string | null): Promise<TokenReport> {
  const hit = memo.get(coinId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;

  let report: TokenReport;
  try {
    const [all, pools] = await Promise.all([
      fetchAllTickers(coinId, (id, page) =>
        cgGet<TickersPage>(key, `/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page)),
      ),
      mint ? fetchPools(key, mint) : [],
    ]);
    report = {
      ok: true,
      map: buildVenueMap(coinId, all.name, all.tickers, pools),
      fetchedAt: new Date().toISOString(),
      pagesRead: all.pagesRead,
      hitPageCap: all.hitPageCap,
      ...(mint ? { mint } : {}),
    };
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }

  memo.delete(coinId);
  memo.set(coinId, { at: Date.now(), report });
  if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return report;
}

/**
 * A token with no CoinGecko coin page, from its Solana pools alone (1 call). 404 when it has no
 * pool against SOL, USDC or USDT. `coinId` is set when the pools name a coin after all (listed
 * since coin_mints was last refreshed), so the caller can read that coin instead.
 */
export async function unlistedReport(key: string, mint: string): Promise<TokenReport | { ok: false; status: 0; coinId: string }> {
  const hit = memo.get(mint);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
  let res: PoolsResponse;
  try {
    res = await cgGet<PoolsResponse>(key, poolsPath(mint), poolsWithNames());
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }
  const token = res.included?.find((i) => i.type === "token" && i.attributes.address === mint)?.attributes;
  if (token?.coingecko_coin_id) return { ok: false, status: 0, coinId: token.coingecko_coin_id };
  const map = poolsVenueMap(mint, token?.name ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`, toPools(res));
  if (map.venues.length === 0) return { ok: false, status: 404 };
  const report = { ok: true as const, map, fetchedAt: new Date().toISOString(), pagesRead: 0, hitPageCap: false, symbol: token?.symbol, mint };
  memo.delete(mint);
  memo.set(mint, { at: Date.now(), report });
  if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return report;
}

/** Without pools the DEX tickers are still listed one by one, only without addresses. */
export async function fetchPools(key: string, mint: string): Promise<PoolInfo[]> {
  try {
    return toPools(await cgGet<PoolsResponse>(key, poolsPath(mint)));
  } catch {
    return [];
  }
}
