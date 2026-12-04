import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { buildVenueMap } from "./venues.ts";

describe("headline", () => {
  // Figures from the independent Python reduction (scripts/hand-check.py).
  it("kamino: counted depth is quoted less idle exchanges and the pool recheck", async () => {
    const k = await loadFixture("kamino");
    const map = buildVenueMap("kamino", k.name, k.tickers);

    const counted = headline(map, "counted");
    expect(counted.top!.id).toBe("binance");
    expect(counted.totalUsd).toBeCloseTo(586_373.32, 2);
    expect(counted.survivingUsd).toBeCloseTo(counted.totalUsd - counted.top!.sellDepthUsd, 6);

    const p = counted.parts;
    expect(counted.quotedUsd).toBeCloseTo(2_848_786.14, 2);
    expect(p.countedUsd).toBeCloseTo(586_373.32, 2);
    expect(p.idleCount).toBe(9);
    expect(p.idleUsd).toBeCloseTo(2_238_421.23, 2);
    expect(counted.idle[0].id).toBe("btcc");
    expect(p.activeCount).toBe(18);
    expect(p.activeUsd).toBeCloseTo(578_212.63, 2);
    expect(p.poolsUsd).toBeCloseTo(8_160.69, 2);
    expect(p.estimatedUsd).toBeCloseTo(p.poolsUsd, 6);
    expect(counted.quotedUsd - p.idleUsd - p.poolCutUsd).toBeCloseTo(p.countedUsd, 6);

    const quoted = headline(map, "quoted");
    expect(quoted.top!.id).toBe("btcc");
    expect(quoted.survivingUsd).toBeCloseTo(2_848_786.14 - 1_616_763.99, 2);
    expect(quoted.parts).toEqual(p);
  });

  it("no depth: no top venue and nothing counted", () => {
    const h = headline(buildVenueMap("none", "None", []), "counted");
    expect(h).toMatchObject({ venueCount: 0, top: null, dependence: null, quotedUsd: 0 });
    expect(h.parts.countedUsd).toBe(0);
  });
});
