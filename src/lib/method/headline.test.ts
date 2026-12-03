import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { buildVenueMap } from "./venues.ts";

describe("headline", () => {
  // Totals from the independent Python reduction (see venues.test.ts).
  it("kamino: largest venue lost, sale into the rest, BTCC as the largest untrusted venue", async () => {
    const k = await loadFixture("kamino");
    const map = buildVenueMap("kamino", k.name, k.tickers);

    const trusted = headline(map, "trusted");
    expect(trusted.top!.id).toBe("binance");
    expect(trusted.totalUsd).toBeCloseTo(610_364.91, 2);
    expect(trusted.survivingUsd).toBeCloseTo(trusted.totalUsd - trusted.top!.sellDepthUsd, 6);
    expect(trusted.sale).toEqual({ kind: "estimate", sizeUsd: 100_000, impactPct: 200_000 / trusted.survivingUsd });
    expect(trusted.untrusted!.totalUsd).toBeCloseTo(2_848_786.14 - 610_364.91, 2);
    expect(trusted.untrusted!.fractionOfReported).toBeCloseTo(2_238_421.23 / 2_848_786.14, 6);
    expect(trusted.untrusted!.largest.id).toBe("btcc");

    const reported = headline(map, "reported");
    expect(reported.top!.id).toBe("btcc");
    expect(reported.survivingUsd).toBeCloseTo(2_848_786.14 - 1_616_763.99, 2);
  });

  it("no depth: no top venue, no sale estimate", () => {
    const h = headline(buildVenueMap("none", "None", []), "trusted");
    expect(h).toMatchObject({ venueCount: 0, top: null, dependence: null, untrusted: null });
    expect(h.sale.kind).toBe("unavailable");
  });
});
