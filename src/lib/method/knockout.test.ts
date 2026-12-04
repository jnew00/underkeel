import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { costToSell, knockOut, presetIds } from "./knockout.ts";
import { buildVenueMap, totalDepth, venuesInView } from "./venues.ts";

async function kamino() {
  const all = await loadFixture("kamino");
  return buildVenueMap("kamino", all.name, all.tickers);
}

describe("knockOut", () => {
  it("removing the largest venue leaves total minus that venue (kamino, reported)", async () => {
    const vs = (await kamino()).venues;
    const ids = presetIds(vs, "largest");
    expect(ids).toEqual(["btcc"]);
    const ko = knockOut(vs, ids);
    expect(ko.totalUsd).toBeCloseTo(2848786.14, 1);
    expect(ko.survivingUsd).toBeCloseTo(2848786.14 - 1616763.99, 1);
    expect(ko.fractionLost!).toBeCloseTo(1616763.99 / 2848786.14, 6);
    expect(ko.removedIds).toEqual(["btcc"]);
  });

  it("knocking out all exchanges leaves only the Solana pools", async () => {
    const vs = (await kamino()).venues;
    const ko = knockOut(vs, presetIds(vs, "exchanges"));
    expect(ko.survivingUsd).toBeCloseTo(totalDepth(vs.filter((v) => v.type === "solana_pool")), 6);
    expect(ko.survivingUsd).toBeCloseTo(32152.28, 1);
  });

  it("ignores venue IDs that are not in the current view", async () => {
    const trusted = venuesInView(await kamino(), "trusted");
    const ko = knockOut(trusted, ["btcc", "no-such-venue"]);
    expect(ko.removedIds).toEqual([]);
    expect(ko.survivingUsd).toBe(ko.totalUsd);
  });
});

describe("costToSell", () => {
  it("estimates 2% × X / S when the sale fits, and a multiple when it does not", async () => {
    const trusted = venuesInView(await kamino(), "trusted");
    const ko = knockOut(trusted, presetIds(trusted, "largest"));
    const S = ko.survivingUsd;

    const small = costToSell(10_000, S);
    expect(small).toEqual({ kind: "estimate", sizeUsd: 10_000, impactPct: (2 * 10_000) / S });

    const solanaOnly = knockOut(trusted, presetIds(trusted, "exchanges")).survivingUsd;
    expect(solanaOnly).toBeLessThan(100_000);
    const big = costToSell(100_000, solanaOnly);
    expect(big).toEqual({ kind: "exceeds", sizeUsd: 100_000, multiple: 100_000 / solanaOnly });
  });

  it("is unavailable when nothing survives", () => {
    expect(costToSell(10_000, 0)).toEqual({ kind: "unavailable", sizeUsd: 10_000 });
  });
});
