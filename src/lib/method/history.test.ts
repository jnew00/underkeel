import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PoolCheckView } from "../api.ts";
import { buildHistory, type SnapshotRow } from "./history.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE } from "./pools.ts";
import { MAX_DEPTH_TO_VOLUME } from "./trust.ts";

// Real snapshot rows from the production D1 (scripts/record-history-fixtures.ts).
const load = (coin: string): { runs: number[]; rows: SnapshotRow[]; checks: PoolCheckView[] } =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "fixtures", "d1", "history", `${coin}.json`), "utf8"));

describe("buildHistory", () => {
  for (const coin of ["kamino", "bc-token"]) {
    const { runs, rows, checks } = load(coin);
    const h = buildHistory(coin, runs, rows, checks);
    const current = runs.filter((t) => rows.some((r) => r.takenAt === t) && !rows.some((r) => r.takenAt === t && r.type === "solana_dex"));
    const stepOf = (t: number) => h.times.findIndex((s, i) => Date.parse(s) <= t && (h.times[i + 1] === undefined || t < Date.parse(h.times[i + 1])));
    const sumAt = (view: "trusted" | "reported", i: number) => h.views[view].reduce((a, s) => a + (s.depth[i] ?? 0), 0);

    it(`${coin}: leaves out the runs written before pools were stored one by one`, () => {
      expect(current.length).toBeGreaterThan(0);
      expect(h.snapshots).toBe(current.length);
      expect(Date.parse(h.times[0])).toBe(current[0]);
      expect(h.views.reported.every((s) => s.type === "exchange" || s.type === "solana_pool")).toBe(true);
    });

    it(`${coin}: each hour's reported depth is the sum of its rows; trusted applies the trust test and the pool estimate`, () => {
      expect(h.stepHours).toBe(1);
      for (const t of current) {
        const at = rows.filter((r) => r.takenAt === t);
        const trusted = at
          .filter((r) => r.volumeUsd > 0 && r.sellDepthUsd <= MAX_DEPTH_TO_VOLUME * r.volumeUsd)
          .reduce((a, r) => a + (r.type === "exchange" ? r.sellDepthUsd : (r.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE) * CP_DEPTH_SHARE_OF_RESERVE), 0);
        const measured = checks.some((c) => c.status === "ok");
        const i = stepOf(t);
        expect(sumAt("reported", i)).toBeCloseTo(at.reduce((a, r) => a + r.sellDepthUsd, 0), -1);
        if (!measured) expect(sumAt("trusted", i)).toBeCloseTo(trusted, -1);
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
