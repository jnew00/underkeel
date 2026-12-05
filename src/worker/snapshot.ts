import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { depthSnapshots, snapshotRuns, tokens, venues } from "../db/schema.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import { fetchAllTickers, tickersQuery } from "../lib/coingecko/tickers.ts";
import type { TickersPage } from "../lib/coingecko/types.ts";
import { buildVenueMap, type VenueMap } from "../lib/method/venues.ts";
import { fetchPools } from "./token.ts";
import watchlist from "./watchlist.json";

// D1 allows 100 bound parameters per statement.
const MAX_PARAMS = 100;

/**
 * R8: saves per-venue depth for every watchlist token, one token per D1 batch so
 * a failure part-way keeps what was written. Tokens that fail are recorded in
 * snapshot_runs and retried next hour.
 */
export async function takeSnapshot(env: Env, takenAt: Date) {
  const db = drizzle(env.DB);
  let calls = 0;
  let rows = 0;
  let tokensOk = 0;
  const failed: { coinId: string; status: number }[] = [];

  for (const w of watchlist.tokens) {
    let map: VenueMap;
    try {
      calls++; // pools
      const [all, pools] = await Promise.all([
        fetchAllTickers(w.coinId, (id, page) => {
          calls++;
          return cgGet<TickersPage>(env.CG_API_KEY, `/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page));
        }),
        fetchPools(env.CG_API_KEY, w.mint),
      ]);
      // A failed pools lookup stores pools by pair; history reads those as re-keyed (history.ts).
      map = buildVenueMap(w.coinId, all.name, all.tickers, pools.ok ? pools.pools : []);
    } catch (e) {
      failed.push({ coinId: w.coinId, status: e instanceof CoinGeckoError ? e.status : 0 });
      continue;
    }

    const token = { coinId: w.coinId, solanaMint: w.mint, name: map.name, symbol: w.symbol, onWatchlist: true };
    const venueRows = map.venues.map((v) => ({ id: v.id, type: v.type, name: v.name }));
    const snapshotRows = map.venues.map((v) => ({
      coinId: w.coinId,
      venueId: v.id,
      takenAt,
      sellDepthUsd: v.sellDepthUsd,
      volumeUsd: v.volumeUsd,
      spreadPct: v.spreadPct,
      method: "reported" as const,
    }));

    const statements = [
      db
        .insert(tokens)
        .values(token)
        .onConflictDoUpdate({ target: tokens.coinId, set: { name: token.name, symbol: token.symbol, onWatchlist: true } }),
      ...chunks(venueRows, 3).map((c) =>
        db
          .insert(venues)
          .values(c)
          .onConflictDoUpdate({ target: venues.id, set: { name: sql`excluded.name`, type: sql`excluded.type` } }),
      ),
      ...chunks(snapshotRows, 7).map((c) => db.insert(depthSnapshots).values(c)),
    ];
    await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
    rows += snapshotRows.length;
    tokensOk++;
  }

  const run = { takenAt, finishedAt: new Date(), tokensOk, failed: JSON.stringify(failed), calls, rows };
  await db.insert(snapshotRuns).values(run).onConflictDoNothing();
  return { ...run, failed };
}

function chunks<T>(xs: T[], paramsPerRow: number): T[][] {
  const size = Math.floor(MAX_PARAMS / (paramsPerRow + 1));
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
