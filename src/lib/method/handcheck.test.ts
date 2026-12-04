// R3 and R4 acceptance: the method reproduces a hand calculation for 5 tokens. The expected
// figures are printed by scripts/hand-check.py, a separate Python reduction of the same fixtures.
import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { saleRatio } from "./knockout.ts";
import { buildVenueMap, type DepthView } from "./venues.ts";

type Sale = number | "no depth left";
const HAND: [coin: string, view: DepthView, venues: number, total: number, top: string, score: number, hhi: number, surviving: number, sale10k: Sale, sale100k: Sale][] = [
  ["kamino", "quoted", 37, 2_848_786.14, "btcc", 56.7527, 0.3355, 1_232_022.15, 0.008117, 0.081167],
  ["kamino", "counted", 28, 586_373.32, "binance", 30.7444, 0.1573, 406_096.55, 0.024625, 0.246247],
  ["pyth-network", "quoted", 91, 5_771_913.19, "hotcoin_global", 32.1242, 0.2073, 3_917_731.64, 0.002552, 0.025525],
  ["pyth-network", "counted", 80, 3_476_162.96, "hotcoin_global", 53.3399, 0.2964, 1_621_981.41, 0.006165, 0.061653],
  ["raydium", "quoted", 98, 5_308_071.41, "btcc", 44.1324, 0.2079, 2_965_494.52, 0.003372, 0.033721],
  ["raydium", "counted", 87, 1_705_940.03, "hotcoin_global", 10.3731, 0.0521, 1_528_980.46, 0.00654, 0.065403],
  ["dogwifcoin", "quoted", 88, 5_277_835.92, "btcc", 26.0413, 0.1092, 3_903_418.13, 0.002562, 0.025619],
  ["dogwifcoin", "counted", 73, 4_429_351.19, "btcc", 31.0298, 0.1498, 3_054_933.39, 0.003273, 0.032734],
  ["binance-staked-sol", "quoted", 1, 847_006.73, "binance", 100, 1, 0, "no depth left", "no depth left"],
  ["binance-staked-sol", "counted", 1, 847_006.73, "binance", 100, 1, 0, "no depth left", "no depth left"],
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
      const r = saleRatio(size, h.survivingUsd);
      if (want === "no depth left") expect(r).toBeNull();
      else expect(r).toBeCloseTo(want, 6);
    }
  });
});
