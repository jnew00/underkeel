import { describe, expect, it } from "vitest";
import type { WalletHolding } from "../api.ts";
import { FIXTURE_COINS, loadFixture, walletBalances } from "../../test/fixtures.ts";
import { headline } from "./headline.ts";
import { buildVenueMap } from "./venues.ts";
import { pickHoldings, rankHoldings } from "./wallet.ts";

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

describe("rankHoldings", () => {
  it("covers at least 8 holdings from the recorded fixtures", () => {
    expect(holdings.length).toBeGreaterThanOrEqual(8);
  });

  it("divides position value by the trusted depth left after losing the top venue", () => {
    for (const r of rankHoldings(holdings, "trusted", "exit")) {
      const h = headline(r.holding.map!, "trusted");
      const expected = h.survivingUsd > 0 ? r.holding.valueUsd! / h.survivingUsd : Infinity;
      expect(r.exitRatio).toBeCloseTo(expected, 9);
      expect(r.flagged).toBe(expected > 1);
    }
  });

  it("puts the worst exit first and flags positions larger than surviving depth", () => {
    const rows = rankHoldings(holdings, "trusted", "exit");
    const ratios = rows.map((r) => r.exitRatio!);
    expect(ratios).toEqual([...ratios].sort((a, b) => b - a));
    expect(rows.some((r) => r.flagged)).toBe(true);
  });

  it("treats a single-venue token as having nothing left", () => {
    const bnsol = rankHoldings(holdings, "reported", "exit").find((r) => r.holding.coinId === "binance-staked-sol")!;
    expect(bnsol.h!.venueCount).toBe(1);
    expect(bnsol.exitRatio).toBe(Infinity);
    expect(bnsol.flagged).toBe(true);
  });

  it("sorts by dependence score when asked, unknowns last", () => {
    const withMissing = [...holdings, { ...holdings[0], coinId: "unread", map: null }];
    const rows = rankHoldings(withMissing, "trusted", "dependence");
    expect(rows.at(-1)!.holding.coinId).toBe("unread");
    expect(rows.at(-1)!.exitRatio).toBeNull();
    const scores = rows.slice(0, -1).map((r) => r.h!.dependence!.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});
