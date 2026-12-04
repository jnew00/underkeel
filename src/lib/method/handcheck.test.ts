// R3 and R4 acceptance: the method reproduces a hand calculation for 5 tokens. The expected
// figures are printed by scripts/hand-check.py, a separate Python reduction of the same fixtures.
import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { costToSell } from "./knockout.ts";
import { buildVenueMap, type DepthView } from "./venues.ts";

type Sale = number | "no depth left";
const HAND: [coin: string, view: DepthView, venues: number, total: number, top: string, score: number, hhi: number, surviving: number, sale10k: Sale, sale100k: Sale][] = [
  ["kamino", "reported", 37, 2_848_786.14, "btcc", 56.7527, 0.3355, 1_232_022.15, 0.0162, 0.1623],
  ["kamino", "trusted", 28, 586_373.32, "binance", 30.7444, 0.1573, 406_096.55, 0.0492, 0.4925],
  ["pyth-network", "reported", 91, 5_771_913.19, "hotcoin_global", 32.1242, 0.2073, 3_917_731.64, 0.0051, 0.051],
  ["pyth-network", "trusted", 76, 3_476_060.91, "hotcoin_global", 53.3415, 0.2964, 1_621_879.36, 0.0123, 0.1233],
  ["raydium", "reported", 98, 5_308_071.41, "btcc", 44.1324, 0.2079, 2_965_494.52, 0.0067, 0.0674],
  ["raydium", "trusted", 84, 1_705_882.71, "hotcoin_global", 10.3735, 0.0521, 1_528_923.14, 0.0131, 0.1308],
  ["dogwifcoin", "reported", 88, 5_277_835.92, "btcc", 26.0413, 0.1092, 3_903_418.13, 0.0051, 0.0512],
  ["dogwifcoin", "trusted", 69, 4_429_250.36, "btcc", 31.0305, 0.1498, 3_054_832.57, 0.0065, 0.0655],
  ["binance-staked-sol", "reported", 1, 847_006.73, "binance", 100, 1, 0, "no depth left", "no depth left"],
  ["binance-staked-sol", "trusted", 1, 847_006.73, "binance", 100, 1, 0, "no depth left", "no depth left"],
];

describe("hand check (scripts/hand-check.py)", () => {
  it.each(HAND)("%s %s", async (coin, view, venues, total, top, score, hhi, surviving, sale10k, sale100k) => {
    const all = await loadFixture(coin);
    const h = headline(buildVenueMap(coin, all.name, all.tickers), view);
    expect(h.venueCount).toBe(venues);
    expect(h.totalUsd).toBeCloseTo(total, 2);
    expect(h.top!.id).toBe(top);
    expect(h.dependence!.score).toBeCloseTo(score, 4);
    expect(h.dependence!.hhi).toBeCloseTo(hhi, 4);
    expect(h.survivingUsd).toBeCloseTo(surviving, 2);
    for (const [size, want] of [[10_000, sale10k], [100_000, sale100k]] as const) {
      const c = costToSell(size, h.survivingUsd);
      if (want === "no depth left") expect(c.kind).toBe("unavailable");
      else expect(c.kind === "estimate" && c.impactPct).toBeCloseTo(want, 4);
    }
  });
});
