import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, fixturePools, loadFixture } from "../../test/fixtures.ts";
import { toPools } from "../coingecko/pools.ts";
import { classifyTicker } from "./classify.ts";
import { DEX_DEPTH_SHARE_OF_RESERVE, matchPools } from "./pools.ts";
import { buildVenueMap, totalDepth } from "./venues.ts";

const upperPair = (a: string, b: string) => [a.toUpperCase(), b.toUpperCase()].sort();

describe("matchPools", () => {
  it.each(FIXTURE_COINS)("%s: one pool per ticker, same pair, reserve within 10% of depth ÷ 2%", async (coin) => {
    const all = await loadFixture(coin);
    const dex = all.tickers.map((t) => classifyTicker(t, coin)).filter((c) => c.kind === "solana_dex" && c.reasons.length === 0);
    const matched = matchPools(dex, toPools(fixturePools(coin)));
    expect(new Set(matched.values()).size).toBe(matched.size);
    for (const [c, p] of matched) {
      expect(upperPair(...p.mints)).toEqual(upperPair(c.ticker.base, c.ticker.target));
      const reserve = c.sellDepthUsd! / DEX_DEPTH_SHARE_OF_RESERVE;
      expect(Math.abs(reserve - p.reserveUsd!) / Math.max(reserve, p.reserveUsd!)).toBeLessThanOrEqual(0.1);
    }
  });
});

describe("pool venues", () => {
  it.each(FIXTURE_COINS)("%s: matched pools are keyed by address and depth totals are unchanged", async (coin) => {
    const all = await loadFixture(coin);
    const without = buildVenueMap(coin, all.name, all.tickers);
    const map = buildVenueMap(coin, all.name, all.tickers, toPools(fixturePools(coin)));
    expect(totalDepth(map.venues)).toBeCloseTo(totalDepth(without.venues), 6);
    expect(new Set(map.venues.map((v) => v.id)).size).toBe(map.venues.length);
    for (const v of map.venues.filter((v) => v.pool)) expect(v.id).toBe(v.pool!.address);
  });
});
