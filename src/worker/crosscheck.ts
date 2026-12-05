import { drizzle } from "drizzle-orm/d1";
import { poolChecks } from "../db/schema.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import { poolsPath, toPools } from "../lib/coingecko/pools.ts";
import { fetchAllTickers, tickersQuery } from "../lib/coingecko/tickers.ts";
import type { PoolsResponse, TickersPage } from "../lib/coingecko/types.ts";
import { JUPITER_LABELS, jupiterQuoter } from "../lib/jupiter.ts";
import { checkPool, type PoolCheck } from "../lib/method/crosscheck.ts";
import { buildVenueMap } from "../lib/method/venues.ts";
import { latestLeaderboard } from "./leaderboard.ts";
import watchlist from "./watchlist.json";

/** Seed tokens (R1, R7): the first 20 of the watchlist. */
export const SEEDS = watchlist.tokens.slice(0, 20);
const TOKENS_PER_RUN = 8; // about 105 tokens, so each about every 13 hours; a check counts for 48
const POOLS_PER_TOKEN = 3;

interface PoolsWithTokens extends PoolsResponse {
  data: (PoolsResponse["data"][number] & { attributes: { token_price_usd?: string } })[];
}

/** The seeds, then the coins of the latest leaderboard run (R9), so its depth figures are measured too. */
async function targets(env: Env): Promise<{ coinId: string; mint: string }[]> {
  const board = await latestLeaderboard(env).catch(() => null);
  const seeds = new Set(SEEDS.map((s) => s.coinId));
  return [...SEEDS, ...(board?.ok ? board.entries.filter((e) => !seeds.has(e.coinId)) : [])];
}

/**
 * R7: Jupiter depth for the top POOLS_PER_TOKEN matched pools of TOKENS_PER_RUN tokens, round robin
 * by hour. Each token's rows are saved as soon as it is done; one whose CoinGecko data fails is skipped.
 */
export async function runCrossChecks(env: Env, at: Date) {
  const db = drizzle(env.DB);
  const quote = jupiterQuoter();
  const all = await targets(env);
  const start = (Math.floor(at.getTime() / 3_600_000) * TOKENS_PER_RUN) % all.length;
  const batch = Array.from({ length: TOKENS_PER_RUN }, (_, i) => all[(start + i) % all.length]);
  const rows: (typeof poolChecks.$inferInsert)[] = [];

  const failed: string[] = [];

  for (const seed of batch) {
    const fetched = await Promise.all([
      fetchAllTickers(seed.coinId, (id, page) =>
        cgGet<TickersPage>(env.CG_API_KEY, `/coins/${encodeURIComponent(id)}/tickers`, tickersQuery(page)),
      ),
      cgGet<PoolsWithTokens>(env.CG_API_KEY, poolsPath(seed.mint), new URLSearchParams({ include: "base_token,quote_token" })),
    ]).catch((e: unknown) => {
      failed.push(`${seed.coinId} (${e instanceof CoinGeckoError ? e.status : "network"})`);
      return null;
    });
    if (!fetched) continue;
    const [all, poolsRes] = fetched;
    const seedRows: (typeof poolChecks.$inferInsert)[] = [];
    // A response this code cannot read fails this token, not the run.
    let map: ReturnType<typeof buildVenueMap>;
    try {
      map = buildVenueMap(seed.coinId, all.name, all.tickers, toPools(poolsRes));
    } catch {
      failed.push(`${seed.coinId} (pools unreadable)`);
      continue;
    }
    const decimals = poolsRes.included?.find((t) => t.attributes.address === seed.mint)?.attributes.decimals;
    const top = map.venues.filter((v) => v.pool).slice(0, POOLS_PER_TOKEN);

    for (const v of top) {
      const raw = poolsRes.data.find((p) => p.attributes.address === v.pool!.address)!;
      const priceUsd = Number(raw.attributes.token_price_usd);
      const [a, b] = toPools({ data: [raw] })[0].mints;
      const quoteMint = a === seed.mint ? b : a;
      const labels = JUPITER_LABELS[v.pool!.dexId];
      let result: PoolCheck | { status: "no_label" | "error"; quotes: number };
      if (!labels) result = { status: "no_label", quotes: 0 };
      else if (decimals === undefined || !(priceUsd > 0)) result = { status: "error", quotes: 0 };
      else {
        try {
          result = await checkPool(
            { pool: v.pool!.address, tokenMint: seed.mint, quoteMint, decimals, priceUsd, reportedUsd: v.sellDepthUsd, dexes: labels },
            quote,
          );
        } catch {
          result = { status: "error", quotes: 0 };
        }
      }
      seedRows.push({
        poolAddress: v.pool!.address,
        checkedAt: at,
        coinId: seed.coinId,
        quoteMint,
        reportedUsd: v.sellDepthUsd,
        jupiterUsd: result.status === "ok" ? result.jupiterUsd : null,
        status: result.status,
        quotes: result.quotes,
      });
    }
    if (seedRows.length) await db.insert(poolChecks).values(seedRows).onConflictDoNothing();
    rows.push(...seedRows);
  }
  return { tokens: batch.map((s) => s.coinId), rows, failed };
}
