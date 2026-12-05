import { desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { coinClass, leaderboardEntries, leaderboardRuns } from "../db/schema.ts";
import type { LeaderboardEntry, LeaderboardReport, LeaderView, PoolCheckView } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import { leaderView } from "../lib/method/leaderboard.ts";
import { withChecks } from "../lib/method/pools.ts";
import type { VenueMap } from "../lib/method/venues.ts";
import {
  classifyCoin,
  detailQuery,
  excludedByName,
  MARKETS_PER_PAGE,
  marketsQuery,
  UNIVERSE_RULE,
  type CoinDetail,
  type MarketRow,
} from "../lib/universe.ts";
import { recentChecks } from "./checks.ts";
import { tokenReport } from "./token.ts";

export const LEADERBOARD_SIZE = 100;
const MAX_MARKET_PAGES = 3;
// A coin's platform and categories rarely change: read its details again after 30 days.
const RECLASSIFY_MS = 30 * 86_400_000;
// Cron Triggers stop at 15 minutes of wall time: give up before that and keep the last run.
const DEADLINE_MS = 12 * 60_000;
// D1 allows 100 bound parameters per statement.
const MAX_PARAMS = 100;

type Skipped = { coinId: string; name: string; reason: string };

/**
 * R9, daily: walks Solana Ecosystem coins by market cap, applies the universe rule, and scores
 * the first LEADERBOARD_SIZE with ±2% depth on at least one venue, in both views. About 250
 * calls a day once the rule's verdicts are cached in coin_class.
 */
export async function buildLeaderboard(env: Env, takenAt: Date) {
  const db = drizzle(env.DB);
  const key = env.CG_API_KEY;
  let calls = 0;
  // Coins whose tickers and pools both came back, with or without depth (for the outage guard below).
  let readOk = 0;
  const started = Date.now();
  const known = new Map((await db.select().from(coinClass)).map((r) => [r.coinId, r]));
  const verdicts: (typeof coinClass.$inferInsert)[] = [];
  const read: { coin: MarketRow; mint: string; map: VenueMap; partial: boolean }[] = [];
  const skipped: Skipped[] = [];
  const skip = (coin: MarketRow, reason: string) => skipped.push({ coinId: coin.id, name: coin.name, reason });

  for (let page = 1; page <= MAX_MARKET_PAGES && read.length < LEADERBOARD_SIZE; page++) {
    calls++;
    const market = await cgGet<MarketRow[]>(key, "/coins/markets", marketsQuery(page));
    for (const coin of market) {
      if (read.length >= LEADERBOARD_SIZE) break;
      if (Date.now() - started > DEADLINE_MS) throw new Error("leaderboard: over 12 minutes, last run kept");
      const byName = excludedByName(coin.name);
      if (byName) {
        skip(coin, byName);
        continue;
      }
      let verdict = known.get(coin.id);
      if (!verdict || takenAt.getTime() - verdict.checkedAt.getTime() > RECLASSIFY_MS) {
        try {
          calls++;
          const c = classifyCoin(await cgGet<CoinDetail>(key, `/coins/${encodeURIComponent(coin.id)}`, detailQuery()));
          verdict = { coinId: coin.id, mint: c.mint, excluded: c.excluded, checkedAt: takenAt };
          verdicts.push(verdict);
        } catch (e) {
          if (e instanceof CoinGeckoError && e.status === 429) throw new Error("leaderboard: rate limited, last run kept");
          skip(coin, `CoinGecko error ${e instanceof CoinGeckoError ? e.status : "network"}`);
          continue;
        }
      }
      if (verdict.excluded !== null || !verdict.mint) {
        skip(coin, verdict.excluded ?? "no Solana mint");
        continue;
      }
      const r = await tokenReport(key, coin.id, verdict.mint);
      if (!r.ok) {
        if (r.status === 429) throw new Error("leaderboard: rate limited, last run kept");
        calls++;
        skip(coin, `CoinGecko error ${r.status || "network"}`);
        continue;
      }
      calls += r.pagesRead + 1; // ticker pages and pools
      // Ranked without its pools, a coin would lose its measured depth and pool names, so it waits for the next run.
      if (r.poolsFailed !== undefined) {
        if (r.poolsFailed === 429) throw new Error("leaderboard: rate limited, last run kept");
        skip(coin, `CoinGecko error ${r.poolsFailed || "network"} on its pools`);
        continue;
      }
      readOk++;
      if (!r.map.venues.some((v) => v.sellDepthUsd > 0)) {
        skip(coin, "no ±2% depth on any venue");
        continue;
      }
      read.push({ coin, mint: verdict.mint, map: r.map, partial: r.hitPageCap });
    }
    if (market.length < MARKETS_PER_PAGE) break;
  }

  // Pool checks apply as on the token page; one query per chunk of coins.
  const checks = new Map<string, PoolCheckView[]>();
  const ids = read.map((r) => r.coin.id);
  for (let i = 0; i < ids.length; i += MAX_PARAMS - 1) {
    for (const [id, list] of await recentChecks(env, ids.slice(i, i + MAX_PARAMS - 1))) checks.set(id, list);
  }
  const entries: LeaderboardEntry[] = read.map(({ coin, mint, map, partial }) => {
    const m = withChecks(map, checks.get(coin.id) ?? []);
    return {
      coinId: coin.id,
      name: coin.name,
      symbol: coin.symbol,
      mint,
      marketCapRank: coin.market_cap_rank,
      marketCapUsd: coin.market_cap,
      partial,
      views: { counted: leaderView(m, "counted"), quoted: leaderView(m, "quoted") },
    };
  });

  // An outage (a pools endpoint failing for every coin, say) would otherwise replace the last board with an empty or
  // mostly substituted one.
  const unread = skipped.filter((s) => s.reason.startsWith("CoinGecko error")).length;
  if (entries.length === 0 || unread > readOk) {
    throw new Error(`leaderboard: ${unread} coins unread and ${readOk} read, last run kept`);
  }

  const statements = [
    ...chunks(verdicts, 4).map((c) =>
      db
        .insert(coinClass)
        .values(c)
        .onConflictDoUpdate({
          target: coinClass.coinId,
          set: { mint: sql`excluded.mint`, excluded: sql`excluded.excluded`, checkedAt: sql`excluded.checked_at` },
        }),
    ),
    ...chunks(entries, 3).map((c) =>
      db.insert(leaderboardEntries).values(c.map((e) => ({ takenAt, coinId: e.coinId, entry: JSON.stringify(e) }))),
    ),
    db.insert(leaderboardRuns).values({
      takenAt,
      finishedAt: new Date(),
      ranked: entries.length,
      skipped: JSON.stringify(skipped),
      calls,
    }),
  ];
  await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
  memo = null;
  return { takenAt, ranked: entries.length, skipped: skipped.length, calls };
}

// The latest run changes once a day; keep it 5 minutes per isolate.
const TTL_MS = 300_000;
let memo: { at: number; report: LeaderboardReport & { ok: true } } | null = null;

export async function latestLeaderboard(env: Env): Promise<LeaderboardReport> {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.report;
  const db = drizzle(env.DB);
  const [run] = await db.select().from(leaderboardRuns).orderBy(desc(leaderboardRuns.takenAt)).limit(1);
  if (!run) return { ok: false, status: 404 };
  const rows = await db.select().from(leaderboardEntries).where(eq(leaderboardEntries.takenAt, run.takenAt));
  const report = {
    ok: true as const,
    takenAt: run.takenAt.toISOString(),
    rule: UNIVERSE_RULE,
    entries: rows.map((r) => JSON.parse(r.entry) as LeaderboardEntry),
    skipped: JSON.parse(run.skipped) as Skipped[],
  };
  memo = { at: Date.now(), report };
  return report;
}

/** The report as the home page's chart needs it: no depth strips, no skipped list (about a fifth of the size). */
export function slimLeaderboard(report: LeaderboardReport & { ok: true }): LeaderboardReport {
  const slim = (v: LeaderView | null) => (v ? { ...v, strip: [] } : null);
  return { ...report, skipped: [], entries: report.entries.map((e) => ({ ...e, views: { counted: slim(e.views.counted), quoted: slim(e.views.quoted) } })) };
}

function chunks<T>(xs: T[], paramsPerRow: number): T[][] {
  const size = Math.floor(MAX_PARAMS / paramsPerRow);
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
