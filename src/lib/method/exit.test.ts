import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { daysToExit, exitRoutes, PARTICIPATION } from "./exit.ts";
import { buildVenueMap, totalDepth, venuesInView } from "./venues.ts";

describe("exitRoutes", () => {
  it("kamino: all venues, pools alone, and all but the deepest (or the knocked out)", async () => {
    const all = await loadFixture("kamino");
    const venues = venuesInView(buildVenueMap("kamino", all.name, all.tickers), "counted");
    const volume = (vs: typeof venues) => vs.reduce((n, v) => n + v.volumeUsd, 0);
    const pools = venues.filter((v) => v.type === "solana_pool");
    const [a, p, w] = exitRoutes(venues, new Set());
    expect(a).toEqual({ key: "all", venueCount: venues.length, depthUsd: totalDepth(venues), volumeUsd: volume(venues) });
    expect(p).toEqual({ key: "pools", venueCount: pools.length, depthUsd: totalDepth(pools), volumeUsd: volume(pools) });
    expect(w.depthUsd).toBeCloseTo(a.depthUsd - venues[0].sellDepthUsd, 6);
    expect(w.volumeUsd).toBeCloseTo(a.volumeUsd - venues[0].volumeUsd, 6);

    const ko = new Set([venues[1].id, venues[2].id]);
    const knocked = exitRoutes(venues, ko)[2];
    expect(knocked.venueCount).toBe(venues.length - 2);
    expect(knocked.depthUsd).toBeCloseTo(a.depthUsd - venues[1].sellDepthUsd - venues[2].sellDepthUsd, 6);

    // A knocked-out pool leaves the pools route; a knocked-out exchange does not change it.
    const exchange = venues.find((v) => v.type === "exchange")!;
    const lessPool = exitRoutes(venues, new Set([pools[0].id, exchange.id]))[1];
    expect(lessPool.venueCount).toBe(pools.length - 1);
    expect(lessPool.depthUsd).toBeCloseTo(p.depthUsd - pools[0].sellDepthUsd, 6);

    // An id not in the view (an old shared link) removes nothing, so the deepest goes as with none.
    expect(exitRoutes(venues, new Set(["no-such-venue"]))[2]).toEqual(w);
  });
});

describe("daysToExit", () => {
  it("is the sale over a tenth of the day's trading, and null when nothing traded", async () => {
    const all = await loadFixture("kamino");
    const [a] = exitRoutes(venuesInView(buildVenueMap("kamino", all.name, all.tickers), "counted"), new Set());
    expect(PARTICIPATION).toBe(0.1);
    expect(daysToExit(a.volumeUsd, a.volumeUsd)).toBeCloseTo(10, 9);
    expect(daysToExit(250_000, a.volumeUsd)).toBeCloseTo(2_500_000 / a.volumeUsd, 9);
    expect(daysToExit(250_000, 0)).toBeNull();
  });
});
