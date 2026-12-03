import type { TokenReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import { fetchAllTickers, tickersQuery } from "../lib/coingecko/tickers.ts";
import type { TickersPage } from "../lib/coingecko/types.ts";
import { buildVenueMap } from "../lib/method/venues.ts";

// CoinGecko refreshes tickers about once a minute, so keep reports for 60 s.
// Per isolate only: the Cache API does nothing on *.workers.dev. Only settled
// reports are kept, because Workers cannot share a pending fetch across requests.
const TTL_MS = 60_000;
const MAX_ENTRIES = 200;
const memo = new Map<string, { at: number; report: TokenReport & { ok: true } }>();

export async function tokenReport(key: string, coinId: string): Promise<TokenReport> {
  const hit = memo.get(coinId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;

  let report: TokenReport;
  try {
    const all = await fetchAllTickers(coinId, (id, page) =>
      cgGet<TickersPage>(key, `/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page)),
    );
    report = {
      ok: true,
      map: buildVenueMap(coinId, all.name, all.tickers),
      fetchedAt: new Date().toISOString(),
      pagesRead: all.pagesRead,
      hitPageCap: all.hitPageCap,
    };
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }

  memo.delete(coinId);
  memo.set(coinId, { at: Date.now(), report });
  if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return report;
}
