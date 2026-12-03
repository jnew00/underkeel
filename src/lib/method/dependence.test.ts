import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, loadFixture } from "../../test/fixtures.ts";
import { dependence, labelFor } from "./dependence.ts";
import { buildVenueMap, totalDepth, venuesInView } from "./venues.ts";

describe("dependence", () => {
  it.each(FIXTURE_COINS)("%s: score is 100 × the largest share, HHI between top share² and 1", async (coin) => {
    const all = await loadFixture(coin);
    const map = buildVenueMap(coin, all.name, all.tickers);
    for (const view of ["reported", "trusted"] as const) {
      const vs = venuesInView(map, view);
      const d = dependence(vs)!;
      const max = Math.max(...vs.map((v) => v.sellDepthUsd));
      expect(d.score).toBeCloseTo((100 * max) / totalDepth(vs), 9);
      expect(d.hhi).toBeGreaterThanOrEqual(d.topShare ** 2 - 1e-12);
      expect(d.hhi).toBeLessThanOrEqual(1);
    }
  });

  // Expected scores from the independent Python reduction.
  it("pinned scores and labels", async () => {
    const k = await loadFixture("kamino");
    const kamino = buildVenueMap("kamino", k.name, k.tickers);
    const reported = dependence(kamino.venues)!;
    expect(reported.score).toBeCloseTo(56.7527, 3);
    expect(reported.topVenueId).toBe("btcc");
    expect(reported.label).toBe("concentrated");
    expect(dependence(venuesInView(kamino, "trusted"))!.score).toBeCloseTo(29.5359, 3);

    const p = await loadFixture("pyth-network");
    const pyth = buildVenueMap("pyth-network", p.name, p.tickers);
    const trusted = dependence(venuesInView(pyth, "trusted"))!;
    expect(trusted.score).toBeCloseTo(53.2398, 3);
    expect(trusted.topVenueId).toBe("hotcoin_global");
  });

  it("labels follow the PRD bands", () => {
    expect(labelFor(34.99)).toBe("spread");
    expect(labelFor(35)).toBe("concentrated");
    expect(labelFor(65)).toBe("concentrated");
    expect(labelFor(65.01)).toBe("single-venue");
  });

  it("returns null with no depth instead of a score of 0", () => {
    expect(dependence([])).toBeNull();
  });
});
