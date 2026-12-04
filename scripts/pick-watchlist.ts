// Picks the 50-token snapshot watchlist (R8) from live CoinGecko data.
//   opr npm run watchlist
// Rule: coins in CoinGecko's Solana Ecosystem category, by market cap, whose
// home platform is Solana; not stablecoins or other USD tokens, staking or LP
// tokens, bridged, wrapped or tokenized assets; with ±2% depth on at least two
// venues. Writes src/worker/watchlist.json, including every skipped coin and why.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { fetchAllTickers, tickersQuery } from "../src/lib/coingecko/tickers.ts";
import type { TickersPage } from "../src/lib/coingecko/types.ts";
import { buildVenueMap } from "../src/lib/method/venues.ts";
import { classifyCoin, detailQuery, excludedByName, marketsQuery, type CoinDetail, type MarketRow } from "../src/lib/universe.ts";

const SIZE = 50;

const key = process.env.CG_API_KEY ?? "";
let calls = 0;
const get = <T>(path: string, query?: URLSearchParams) => {
  calls++;
  return cgGet<T>(key, path, query);
};

const market = await get<MarketRow[]>("/coins/markets", marketsQuery(1));

const tokens = [];
const skipped: { coinId: string; reason: string }[] = [];
for (const c of market) {
  if (tokens.length >= SIZE) break;
  const byName = excludedByName(c.name);
  if (byName) {
    skipped.push({ coinId: c.id, reason: byName });
    continue;
  }
  const cls = classifyCoin(await get<CoinDetail>(`/coins/${encodeURIComponent(c.id)}`, detailQuery()));
  if (cls.excluded !== null) {
    skipped.push({ coinId: c.id, reason: cls.excluded });
    continue;
  }
  const mint = cls.mint;
  const all = await fetchAllTickers(c.id, (id, page) =>
    get<TickersPage>(`/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page)),
  );
  const map = buildVenueMap(c.id, all.name, all.tickers);
  if (map.venues.length < 2) {
    skipped.push({ coinId: c.id, reason: `${map.venues.length} venue(s) with depth` });
    continue;
  }
  tokens.push({
    coinId: c.id,
    symbol: c.symbol,
    name: c.name,
    mint,
    marketCapRank: c.market_cap_rank,
    venues: map.venues.length,
    tickerPages: all.pagesRead,
  });
  console.log(`${tokens.length}. ${c.id}: ${map.venues.length} venues, ${all.pagesRead} page(s)`);
}

const out = {
  picked_at: new Date().toISOString(),
  rule: "Solana Ecosystem by market cap; home platform Solana; not a stablecoin or USD token, staking or LP token, bridged, wrapped or tokenized asset; depth on 2+ venues",
  calls,
  tokens,
  skipped,
};
await writeFile(join(import.meta.dirname, "..", "src", "worker", "watchlist.json"), JSON.stringify(out, null, 2) + "\n");
const pagesPerRun = tokens.reduce((a, t) => a + t.tickerPages, 0);
console.log(`${tokens.length} tokens, ${skipped.length} skipped, ${calls} calls. Snapshot run ≈ ${pagesPerRun} calls/hour, ${pagesPerRun * 24 * 30} a month.`);
