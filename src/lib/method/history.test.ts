import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PoolCheckView } from "../api.ts";
import { buildHistory, depthDrops, DROP_TO, stepTotals, thinnestSince, type SnapshotRow } from "./history.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE } from "./pools.ts";
import { isIdle } from "./turnover.ts";

// Real snapshot rows from the production D1 (scripts/record-history-fixtures.ts).
const load = (coin: string): { runs: number[]; rows: SnapshotRow[]; checks: PoolCheckView[] } =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "fixtures", "d1", "history", `${coin}.json`), "utf8"));

describe("buildHistory", () => {
  for (const coin of ["kamino", "bc-token"]) {
    const { runs, rows, checks } = load(coin);
    const h = buildHistory(coin, runs, rows, checks);
    const current = runs.filter((t) => rows.some((r) => r.takenAt === t) && !rows.some((r) => r.takenAt === t && r.type === "solana_dex"));
    const stepOf = (t: number) => h.times.findIndex((s, i) => Date.parse(s) <= t && (h.times[i + 1] === undefined || t < Date.parse(h.times[i + 1])));
    const sumAt = (view: "counted" | "quoted", i: number) => h.views[view].reduce((a, s) => a + (s.depth[i] ?? 0), 0);

    it(`${coin}: leaves out the runs written before pools were stored one by one`, () => {
      expect(current.length).toBeGreaterThan(0);
      expect(h.snapshots).toBe(current.length);
      expect(Date.parse(h.times[0])).toBe(current[0]);
      expect(h.views.quoted.every((s) => s.type === "exchange" || s.type === "solana_pool")).toBe(true);
    });

    it(`${coin}: each hour's quoted depth is the sum of its rows; counted leaves out idle exchanges and estimates pools`, () => {
      expect(h.stepHours).toBe(1);
      for (const t of current) {
        const at = rows.filter((r) => r.takenAt === t);
        const counted = at
          .filter((r) => r.type !== "exchange" || !isIdle(r.sellDepthUsd, r.volumeUsd))
          .reduce((a, r) => a + (r.type === "exchange" ? r.sellDepthUsd : (r.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE) * CP_DEPTH_SHARE_OF_RESERVE), 0);
        const measured = checks.some((c) => c.status === "ok");
        const i = stepOf(t);
        expect(sumAt("quoted", i)).toBeCloseTo(at.reduce((a, r) => a + r.sellDepthUsd, 0), -1);
        if (!measured) expect(sumAt("counted", i)).toBeCloseTo(counted, -1);
      }
    });
  }

  it("marks a pool gone when it leaves two snapshots, not when a failed pools lookup re-keys it", () => {
    const { runs, rows, checks } = load("bc-token");
    const pool = rows.filter((r) => r.type === "solana_pool").at(-1)!;
    const [, t1, t2] = runs.filter((t) => rows.some((r) => r.takenAt === t && r.type === "solana_pool")).slice(-3);
    const later = (r: SnapshotRow) => r.venueId === pool.venueId && r.takenAt >= t1;

    const gone = buildHistory("bc-token", runs, rows.filter((r) => !later(r)), checks).events;
    expect(gone).toEqual([expect.objectContaining({ kind: "gone", venueId: pool.venueId, at: new Date(t1).toISOString() })]);

    // Without pools the same ticker is keyed `dex:base/target` (venues.ts).
    const rekeyed = rows.map((r) => (later(r) ? { ...r, venueId: `raydium-clmm:${r.venueId}` } : r));
    expect(buildHistory("bc-token", runs, rekeyed, checks).events).toEqual([]);
    expect(t2).toBeGreaterThan(t1);
  });
});

describe("depth drops and the thinnest hour", () => {
  const { runs, rows, checks } = load("kamino");
  const h = buildHistory("kamino", runs, rows, checks);
  const totals = stepTotals(h.views.counted);

  it("thinnestSince: the lowest total read from a time on, against the latest", () => {
    const read = totals.filter((x): x is number => x !== null);
    const t = thinnestSince(totals, h.times, 0)!;
    expect(t.usd).toBe(Math.min(...read));
    expect(t.latestUsd).toBe(read.at(-1));
    expect(thinnestSince(totals, h.times, Date.parse(h.times.at(-1)!) + 1)).toBeNull();
  });

  it("names each fall under half the day before, with the venue that lost most", () => {
    const drops = depthDrops(h, "counted");
    expect(drops.length).toBeGreaterThan(0);
    for (const d of drops) {
      const i = h.times.indexOf(d.at);
      const before = totals.slice(Math.max(0, i - 24), i).filter((x): x is number => x !== null).sort((a, b) => a - b);
      const base = before.length % 2 ? before[before.length >> 1] : (before[before.length / 2 - 1] + before[before.length / 2]) / 2;
      expect(totals[i]!).toBeLessThan(DROP_TO * base);
      expect(d.fall).toBeGreaterThan(1 - DROP_TO);
      expect(d.venue).not.toBeNull();
    }
    // 4 Dec 18:05 UTC: Binance's book thinned for an hour.
    expect(drops[0]).toMatchObject({ at: "2026-12-04T18:05:15.000Z", hours: 1, venue: { name: "Binance", how: "fell" } });
  });

  it("says when the venue was missing from CoinGecko's snapshot that hour", () => {
    const at = Date.parse("2026-12-04T18:05:15.000Z");
    const binance = rows.find((r) => r.name === "Binance")!.venueId;
    const gap = buildHistory("kamino", runs, rows.filter((r) => !(r.takenAt === at && r.venueId === binance)), checks);
    expect(depthDrops(gap, "counted")[0].venue).toMatchObject({ name: "Binance", how: "missing", toUsd: 0 });
  });

  it("says the drop lasted at least as long when the hour after it was not read", () => {
    const after = Date.parse("2026-12-04T19:05:15.000Z");
    const unread = buildHistory("kamino", runs, rows.filter((r) => r.takenAt !== after), checks);
    expect(depthDrops(unread, "counted")[0]).toMatchObject({ at: "2026-12-04T18:05:15.000Z", hours: 1, atLeast: true });
    expect(depthDrops(h, "counted")[0].atLeast).toBe(false);
  });

  it("names a pool that a failed pools lookup re-keyed, not as missing", () => {
    // Pools alone, so the pools' own fall is the drop; their measured figures do not follow a new key.
    const at = h.times.length - 3;
    const t = Date.parse(h.times[at]);
    const rekeyed = buildHistory("kamino", runs, rows.map((r) => (r.takenAt === t && r.type === "solana_pool" ? { ...r, venueId: `orca:${r.venueId}` } : r)), checks);
    const pools = (v: "counted" | "quoted") => rekeyed.views[v].filter((s) => s.type === "solana_pool");
    const drop = depthDrops({ ...rekeyed, views: { counted: pools("counted"), quoted: pools("quoted") } }, "counted").find((d) => d.at === h.times[at]);
    expect(drop?.venue).toMatchObject({ type: "solana_pool", how: "rekeyed" });
  });
});
