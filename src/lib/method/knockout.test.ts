import { describe, expect, it } from "vitest";
import { loadFixture } from "../../test/fixtures.ts";
import { knockOut, presetIds, saleRatio } from "./knockout.ts";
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
    const counted = venuesInView(await kamino(), "counted");
    const ko = knockOut(counted, ["btcc", "no-such-venue"]);
    expect(ko.removedIds).toEqual([]);
    expect(ko.survivingUsd).toBe(ko.totalUsd);
  });
});

describe("saleRatio", () => {
  it("is the sale over the depth, a share up to 1 and a multiple above it", async () => {
    const counted = venuesInView(await kamino(), "counted");
    const S = knockOut(counted, presetIds(counted, "largest")).survivingUsd;
    expect(saleRatio(10_000, S)).toBe(10_000 / S);

    const solanaOnly = knockOut(counted, presetIds(counted, "exchanges")).survivingUsd;
    expect(solanaOnly).toBeLessThan(100_000);
    expect(saleRatio(100_000, solanaOnly)!).toBeGreaterThan(1);
  });

  it("is null when there is no depth", () => {
    expect(saleRatio(10_000, 0)).toBeNull();
  });
});
