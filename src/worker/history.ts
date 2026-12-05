import { and, desc, eq, gte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { depthSnapshots, poolChecks, snapshotRuns, venues } from "../db/schema.ts";
import type { HistoryReport, ThinnestReport } from "../lib/api.ts";
import { buildHistory, HISTORY_DAYS, thinnestSince, viewTotals } from "../lib/method/history.ts";
import watchlist from "./watchlist.json";

const ON_WATCHLIST = new Set(watchlist.tokens.map((t) => t.coinId));
// Snapshots land once an hour; keep a coin's history 5 minutes per isolate.
const TTL_MS = 300_000;
const MAX_ENTRIES = 60;
const memo = new Map<string, { at: number; report: HistoryReport & { ok: true } }>();

/** R12: the last HISTORY_DAYS of hourly snapshots for a watchlist coin; 404 for any other coin. */
export async function historyReport(env: Env, coinId: string): Promise<HistoryReport> {
  if (!ON_WATCHLIST.has(coinId)) return { ok: false, status: 404 };
  const hit = memo.get(coinId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
  const report = await loadHistory(env, coinId);
  memo.delete(coinId);
  memo.set(coinId, { at: Date.now(), report });
  if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  return report;
}

async function loadHistory(env: Env, coinId: string): Promise<HistoryReport & { ok: true }> {
  const db = drizzle(env.DB);
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000);
  const [runs, rows, checks] = await Promise.all([
    db.select({ takenAt: snapshotRuns.takenAt }).from(snapshotRuns).where(gte(snapshotRuns.takenAt, since)),
    db
      .select({
        takenAt: depthSnapshots.takenAt,
        venueId: depthSnapshots.venueId,
        name: venues.name,
        type: venues.type,
        sellDepthUsd: depthSnapshots.sellDepthUsd,
        volumeUsd: depthSnapshots.volumeUsd,
        spreadPct: depthSnapshots.spreadPct,
      })
      .from(depthSnapshots)
      .innerJoin(venues, eq(venues.id, depthSnapshots.venueId))
      .where(and(eq(depthSnapshots.coinId, coinId), gte(depthSnapshots.takenAt, since))),
    db
      .select()
      .from(poolChecks)
      .where(and(eq(poolChecks.coinId, coinId), gte(poolChecks.checkedAt, new Date(since.getTime() - 48 * 3_600_000))))
      .orderBy(desc(poolChecks.checkedAt)),
  ]);

  return buildHistory(
    coinId,
    runs.map((r) => r.takenAt.getTime()),
    rows.map((r) => ({ ...r, takenAt: r.takenAt.getTime() })),
    checks.map((c) => ({
      pool: c.poolAddress,
      checkedAt: c.checkedAt.toISOString(),
      reportedUsd: c.reportedUsd,
      jupiterUsd: c.jupiterUsd,
      status: c.status,
    })),
  );
}

/** The leaderboard's thinnest-hour figure covers this many days. */
export const THINNEST_DAYS = 7;
const THINNEST_TTL_MS = 30 * 60_000;
/** A report missing a coin whose history could not be read is kept only this long. */
const THINNEST_PARTIAL_TTL_MS = 60_000;
const BATCH = 5;
let thinMemo: { at: number; ttl: number; report: ThinnestReport & { ok: true } } | null = null;

/**
 * Each watchlist coin's thinnest hour of counted depth over THINNEST_DAYS, against its latest hour,
 * as the token page's depth history gives it. Reads D1 only; kept 30 minutes per isolate.
 */
export async function thinnestReport(env: Env): Promise<ThinnestReport> {
  if (thinMemo && Date.now() - thinMemo.at < thinMemo.ttl) return thinMemo.report;
  const since = Date.now() - THINNEST_DAYS * 86_400_000;
  const coins: (ThinnestReport & { ok: true })["coins"] = {};
  const ids = [...ON_WATCHLIST];
  let partial = false;
  for (let i = 0; i < ids.length; i += BATCH) {
    // Not through the memo: fifty full histories held at once would crowd the isolate's memory.
    const reports = await Promise.all(
      ids.slice(i, i + BATCH).map(async (id) => {
        const hit = memo.get(id);
        if (hit && Date.now() - hit.at < TTL_MS) return hit.report;
        try {
          return await loadHistory(env, id);
        } catch {
          partial = true;
          return null;
        }
      }),
    );
    for (const r of reports) {
      if (!r) continue;
      const t = thinnestSince(viewTotals(r, "counted"), r.times, since);
      if (t) coins[r.coinId] = { usd: Math.round(t.usd), at: t.at, latestUsd: Math.round(t.latestUsd) };
    }
  }
  const report = { ok: true as const, days: THINNEST_DAYS, coins };
  thinMemo = { at: Date.now(), ttl: partial ? THINNEST_PARTIAL_TTL_MS : THINNEST_TTL_MS, report };
  return report;
}
