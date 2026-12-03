import { describe, expect, it } from "vitest";
import { COIN_ID } from "./api.ts";
import { coinListSolana, SEEDS, searchResponse, tokenInfo } from "../test/fixtures.ts";
import { hitFromTokenInfo, rankSearch, SOLANA_ADDRESS, solanaCoins } from "./search.ts";

const coins = solanaCoins(coinListSolana());
const mintOf = new Map(coins.map((c) => [c.id, c.mint]));
const coinOf = new Map(coins.map((c) => [c.mint, c.id]));

describe("R1: every seed token resolves from name, ticker and mint", () => {
  it.each(SEEDS)("$coinId", (s) => {
    expect(rankSearch(s.name, searchResponse(s.name).coins, mintOf).best).toBe(s.coinId);
    expect(rankSearch(s.ticker, searchResponse(s.ticker).coins, mintOf).best).toBe(s.coinId);
    expect(SOLANA_ADDRESS.test(s.mint)).toBe(true);
    expect(coinOf.get(s.mint)).toBe(s.coinId);
    // The onchain fallback, for mints listed since the daily coin list refresh.
    expect(hitFromTokenInfo(tokenInfo(s.mint))?.id).toBe(s.coinId);
  });
});

it("every Solana coin ID passes the token route's check", () => {
  expect(coins.filter((c) => !COIN_ID.test(c.id)).map((c) => c.id)).toEqual([]);
});

describe("rankSearch", () => {
  it("keeps only coins with a Solana mint, in CoinGecko's order", () => {
    const res = searchResponse("TRUMP").coins;
    const { hits } = rankSearch("TRUMP", res, mintOf);
    expect(hits.length).toBe(res.filter((c) => mintOf.has(c.id)).length);
    expect(hits.length).toBeLessThan(res.length);
    expect(hits.map((h) => h.id)).toEqual(res.map((c) => c.id).filter((id) => mintOf.has(id)));
  });

  it("opens the largest coin when several share the ticker", () => {
    const { hits, best } = rankSearch("bp", searchResponse("BP").coins, mintOf);
    expect(hits.filter((h) => h.symbol.toLowerCase() === "bp").length).toBeGreaterThan(1);
    expect(best).toBe("backpack");
  });

  it("lists matches without opening one when nothing matches exactly", () => {
    const { hits, best } = rankSearch("Pudgy", searchResponse("Pudgy Penguins").coins, mintOf);
    expect(hits.length).toBeGreaterThan(0);
    expect(best).toBeNull();
  });
});
