// Depth history (R12) from the hourly snapshots (R8). Snapshots hold per-venue figures as
// CoinGecko lists them; each hour is counted here as the token page counts it now: the idle test
// on that hour's exchange depth and volume, and pools at their Jupiter-measured or estimated depth
// with the checks of that hour.
import type { HistoryReport, HistorySeries, PoolCheckView, VenueEvent } from "../api.ts";
import type { VenueType } from "./classify.ts";
import { withChecks } from "./pools.ts";
import { isIdle } from "./turnover.ts";
import { venuesInView, type DepthView, type Venue, type VenueMap } from "./venues.ts";

export const HISTORY_DAYS = 14;
/** At most this many steps per series; longer windows average several hours per step. */
const MAX_STEPS = HISTORY_DAYS * 24;
const HOUR = 3_600_000;
const CHECK_MAX_AGE_MS = 48 * HOUR;
/**
 * A venue holding at least this share of reported depth that is then missing from two snapshots
 * in a row is marked gone. One missing snapshot is often a ticker CoinGecko marked stale for an hour.
 */
export const EVENT_MIN_SHARE = 0.01;

export interface SnapshotRow {
  takenAt: number;
  venueId: string;
  name: string;
  /** solana_dex: one row per DEX, written before pools were stored one by one (4 Dec 2026). */
  type: VenueType | "solana_dex";
  sellDepthUsd: number;
  volumeUsd: number;
  spreadPct: number | null;
}

/**
 * `runs` are the snapshot times in the window (ms); a run without rows for the coin is a gap, not
 * an absence. Runs holding DEX-level rows are left out: their venues do not compare with pools.
 * `checks` are the coin's Jupiter checks, newest first.
 */
export function buildHistory(
  coinId: string,
  runs: number[],
  rows: SnapshotRow[],
  checks: PoolCheckView[],
): HistoryReport & { ok: true } {
  const legacy = new Set(rows.filter((r) => r.type === "solana_dex").map((r) => r.takenAt));
  runs = runs.filter((t) => !legacy.has(t));
  const byRun = new Map<number, (SnapshotRow & { type: VenueType })[]>();
  for (const r of rows as (SnapshotRow & { type: VenueType })[]) {
    if (legacy.has(r.takenAt)) continue;
    const list = byRun.get(r.takenAt) ?? [];
    list.push(r);
    byRun.set(r.takenAt, list);
  }
  const allRuns = [...new Set([...runs, ...byRun.keys()])].sort((a, b) => a - b);
  const hours = allRuns.filter((t) => byRun.has(t));
  const empty = { ok: true as const, coinId, snapshots: 0, stepHours: 1, times: [], views: { counted: [], quoted: [] }, events: [] };
  if (hours.length === 0) return empty;

  const t0 = allRuns[0];
  const span = (allRuns.at(-1)! - t0) / HOUR + 1;
  const stepHours = Math.max(1, Math.ceil(span / MAX_STEPS));
  const stepMs = stepHours * HOUR;
  const steps = Math.floor((allRuns.at(-1)! - t0) / stepMs) + 1;
  const covered = new Array<number>(steps).fill(0);
  const acc: Record<DepthView, Map<string, { name: string; type: VenueType; sums: number[] }>> = {
    counted: new Map(),
    quoted: new Map(),
  };

  for (const t of hours) {
    const step = Math.floor((t - t0) / stepMs);
    covered[step]++;
    const venues: Venue[] = byRun.get(t)!.map((r) => ({
      id: r.venueId,
      name: r.name,
      type: r.type,
      pairs: [],
      sellDepthUsd: r.sellDepthUsd,
      volumeUsd: r.volumeUsd,
      spreadPct: r.spreadPct,
      depthToVolume: r.volumeUsd > 0 ? r.sellDepthUsd / r.volumeUsd : null,
      idle: r.type === "exchange" && isIdle(r.sellDepthUsd, r.volumeUsd),
    }));
    const map: VenueMap = { coinId, name: coinId, venues, excluded: [], tickerCount: 0, marketCapUsd: null, dataAsOf: null };
    const scored = withChecks(
      map,
      checks.filter((c) => {
        const at = Date.parse(c.checkedAt);
        return at <= t && t - at < CHECK_MAX_AGE_MS;
      }),
    );
    for (const view of ["counted", "quoted"] as const) {
      for (const v of venuesInView(scored, view)) {
        const a = acc[view].get(v.id) ?? { name: v.name, type: v.type, sums: new Array<number>(steps).fill(0) };
        a.sums[step] += v.sellDepthUsd;
        acc[view].set(v.id, a);
      }
    }
  }

  const series = (view: DepthView): HistorySeries[] =>
    [...acc[view]]
      .map(([id, a]) => ({
        id,
        name: a.name,
        type: a.type,
        depth: a.sums.map((s, i) => (covered[i] ? Math.round((s / covered[i]) * 100) / 100 : null)),
      }))
      .sort((x, y) => latest(y.depth) - latest(x.depth) || peak(y.depth) - peak(x.depth));

  return {
    ok: true,
    coinId,
    snapshots: hours.length,
    stepHours,
    times: Array.from({ length: steps }, (_, i) => new Date(t0 + i * stepMs).toISOString()),
    views: { counted: series("counted"), quoted: series("quoted") },
    events: venueEvents(hours, byRun),
  };
}

/** Gone: present, then missing from the next two snapshots read. Back: present again after gone. */
function venueEvents(hours: number[], byRun: Map<number, (SnapshotRow & { type: VenueType })[]>): VenueEvent[] {
  const present = hours.map((t) => new Map(byRun.get(t)!.map((r) => [r.venueId, r])));
  const totals = hours.map((t) => byRun.get(t)!.reduce((a, r) => a + r.sellDepthUsd, 0));
  const ids = new Set(present.flatMap((p) => [...p.keys()]));
  const events: VenueEvent[] = [];
  for (const id of ids) {
    let gone = false;
    for (let i = 1; i < hours.length; i++) {
      const here = present[i].get(id);
      if (here && gone) {
        events.push(event(hours[i], "back", here, totals[i]));
        gone = false;
      }
      const before = present[i - 1].get(id);
      if (here || gone || !before || i + 1 >= hours.length || present[i + 1].has(id)) continue;
      if (before.sellDepthUsd / totals[i - 1] < EVENT_MIN_SHARE) continue;
      if (before.type === "solana_pool" && rekeyed(before, present[i - 1], [present[i], present[i + 1]])) continue;
      events.push(event(hours[i], "gone", before, totals[i - 1]));
      gone = true;
    }
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * A pool is keyed by its address only when the pools lookup matched it, else by `dex:base/target`, so
 * a failed lookup or a missed match moves the same pool to another key. A pool is not counted as gone
 * when a pool key absent the hour before appears holding half its depth or more.
 */
function rekeyed(pool: SnapshotRow, before: Map<string, SnapshotRow>, after: Map<string, SnapshotRow>[]) {
  return after.some((run) =>
    [...run.values()].some((r) => r.type === "solana_pool" && !before.has(r.venueId) && r.sellDepthUsd >= pool.sellDepthUsd / 2),
  );
}

const event = (t: number, kind: VenueEvent["kind"], r: SnapshotRow & { type: VenueType }, total: number): VenueEvent => ({
  at: new Date(t).toISOString(),
  kind,
  venueId: r.venueId,
  name: r.name,
  type: r.type,
  depthUsd: r.sellDepthUsd,
  share: r.sellDepthUsd / total,
});

const latest = (xs: (number | null)[]) => {
  for (let i = xs.length - 1; i >= 0; i--) if (xs[i] !== null) return xs[i]!;
  return 0;
};
const peak = (xs: (number | null)[]) => Math.max(0, ...xs.map((x) => x ?? 0));
