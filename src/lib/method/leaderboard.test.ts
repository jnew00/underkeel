import { describe, expect, it } from "vitest";
import type { LeaderboardEntry } from "../api.ts";
import { FIXTURE_COINS, loadFixture } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { leaderView, rankEntries } from "./leaderboard.ts";
import { buildVenueMap } from "./venues.ts";

const maps = await Promise.all(
  FIXTURE_COINS.map(async (id) => {
    const all = await loadFixture(id);
    return buildVenueMap(id, all.name, all.tickers);
  }),
);

describe("leaderView", () => {
  it("gives the token page's score and depth left, and a strip that sums to the total", () => {
    for (const map of maps) {
      for (const view of ["trusted", "reported"] as const) {
        const h = headline(map, view);
        const l = leaderView(map, view)!;
        expect(l.score).toBe(h.dependence!.score);
        expect(l.top.id).toBe(h.top!.id);
        expect(l.survivingUsd).toBe(h.survivingUsd);
        expect(l.strip.reduce((a, v) => a + v.sellDepthUsd, 0)).toBeCloseTo(h.totalUsd, 6);
        expect(l.strip.some((v) => v.id === l.top.id)).toBe(true);
        expect(l.strip.filter((v) => v.id.startsWith("more-")).length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("is null for a view with no depth", () => {
    expect(leaderView(buildVenueMap("none", "None", []), "trusted")).toBeNull();
  });
});

describe("rankEntries", () => {
  it("puts the highest score first and coins with no depth in the view last", () => {
    const entries: LeaderboardEntry[] = maps.map((map, i) => ({
      coinId: map.coinId,
      name: map.name,
      symbol: map.coinId,
      mint: "",
      marketCapRank: i + 1,
      marketCapUsd: map.marketCapUsd,
      partial: false,
      views: { trusted: leaderView(map, "trusted"), reported: leaderView(map, "reported") },
    }));
    const empty = { ...entries[0], coinId: "empty", marketCapRank: 999, views: { trusted: null, reported: null } };
    const ranked = rankEntries([empty, ...entries], "trusted");
    const scores = ranked.slice(0, -1).map((e) => e.views.trusted!.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(ranked.at(-1)!.coinId).toBe("empty");
  });
});
