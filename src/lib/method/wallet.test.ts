import { describe, expect, it } from "vitest";
import type { WalletHolding } from "../api.ts";
import { FIXTURE_COINS, loadFixture, walletBalances } from "../../test/fixtures.ts";
import { buildVenueMap, totalDepth, venuesInView } from "./venues.ts";
import { pickHoldings, quoteFits, rankHoldings } from "./wallet.ts";

// An exchange hot wallet; the largest labelled holder of KMNO, JTO, ORCA and MET.
const balances = walletBalances("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM").data.attributes.balances;
const { picked, unranked } = pickHoldings(balances, 20);

// Holdings whose tickers are recorded in fixtures/, with their real venue maps.
const holdings: WalletHolding[] = await Promise.all(
  picked
    .filter((p) => FIXTURE_COINS.includes(p.coinId))
    .map(async (p) => {
      const all = await loadFixture(p.coinId);
      return { ...p, map: buildVenueMap(p.coinId, all.name, all.tickers), partial: all.hitPageCap };
    }),
);

describe("pickHoldings", () => {
  it("ranks the 20 largest holdings with a CoinGecko coin and lists the rest", () => {
    expect(picked).toHaveLength(20);
    expect(picked.length + unranked.length).toBe(balances.length);
    expect(unranked.filter((u) => u.reason === "no_coin").length).toBe(balances.filter((b) => !b.coingecko_coin_id).length);
    const values = picked.map((p) => p.valueUsd!);
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });
});

describe("quoteFits", () => {
  it("is true when the quote is within 1 - √0.98 of the value, on either side", () => {
    expect(quoteFits(100_000, 99_000)).toBe(true);
    expect(quoteFits(100_000, 101_000)).toBe(true);
    expect(quoteFits(100_000, 98_900)).toBe(false);
    expect(quoteFits(100_000, 101_100)).toBe(false);
    expect(quoteFits(null, 50)).toBe(false);
    expect(quoteFits(0, 0)).toBe(false);
  });
});

describe("rankHoldings", () => {
  it("covers at least 8 holdings from the recorded fixtures", () => {
    expect(holdings.length).toBeGreaterThanOrEqual(8);
  });

  it("divides position value by the counted pool depth, and by what is left without the largest pool", () => {
    for (const r of rankHoldings(holdings, "counted", "exit")) {
      const venues = venuesInView(r.holding.map!, "counted");
      const pools = venues.filter((v) => v.type === "solana_pool");
      const depth = totalDepth(pools);
      const left = depth - Math.max(0, ...pools.map((v) => v.sellDepthUsd));
      expect(r.poolsUsd).toBeCloseTo(depth, 6);
      expect(r.poolsUsd + r.exchangesUsd).toBeCloseTo(totalDepth(venues), 6);
      if (depth > 0) expect(r.nowRatio).toBeCloseTo(r.holding.valueUsd! / depth, 9);
      const expected = left > 0 ? r.holding.valueUsd! / left : Infinity;
      expect(r.exitRatio).toBeCloseTo(expected, 9);
      expect(r.flagged).toBe(expected > 1);
    }
  });

  it("puts the worst exit first and flags positions larger than the pool depth left", () => {
    const rows = rankHoldings(holdings, "counted", "exit");
    const ratios = rows.map((r) => r.exitRatio!);
    expect(ratios).toEqual([...ratios].sort((a, b) => b - a));
    expect(rows.some((r) => r.flagged)).toBe(true);
  });

  it("treats depth that is all on exchanges as nothing a wallet can sell into", () => {
    const bnsol = rankHoldings(holdings, "quoted", "exit").find((r) => r.holding.coinId === "binance-staked-sol")!;
    expect(bnsol.poolsUsd).toBe(0);
    expect(bnsol.exchangesUsd).toBeGreaterThan(0);
    expect(bnsol.top).toBeNull();
    expect(bnsol.nowRatio).toBe(Infinity);
    expect(bnsol.exitRatio).toBe(Infinity);
    expect(bnsol.flagged).toBe(true);
  });

  it("sorts by dependence on one pool when asked, unknowns last", () => {
    const withMissing = [...holdings, { ...holdings[0], coinId: "unread", map: null }];
    const rows = rankHoldings(withMissing, "counted", "dependence");
    const unread = rows.find((r) => r.holding.coinId === "unread")!;
    expect(unread.read).toBe(false);
    expect(unread.exitRatio).toBeNull();
    const scores = rows.map((r) => r.dependence?.score ?? null);
    const known = scores.filter((x) => x !== null);
    expect(known.length).toBeGreaterThan(0);
    expect(scores.slice(0, known.length)).toEqual([...known].sort((a, b) => b - a));
  });
});
