import { cacheLife } from "next/cache";
import { cgGet, CoinGeckoError } from "./client.ts";
import { fetchAllTickers, tickersQuery, type AllTickers } from "./tickers.ts";
import type { TickersPage } from "./types.ts";

// Errors lose their class crossing a "use cache" boundary, so failures come
// back as values.
export type TickersResult =
  | { ok: true; all: AllTickers; fetchedAt: string }
  | { ok: false; status: number };

/** All tickers with depth for a coin. Cached for about a minute, matching CoinGecko's own refresh. */
export async function getTickers(coinId: string): Promise<TickersResult> {
  "use cache";
  cacheLife("minutes");
  try {
    const all = await fetchAllTickers(coinId, (id, page) =>
      cgGet<TickersPage>(`/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page)),
    );
    return { ok: true, all, fetchedAt: new Date().toISOString() };
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }
}
