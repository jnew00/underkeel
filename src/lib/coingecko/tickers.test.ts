import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, fixtureMeta, fixturePage, loadFixture } from "../../test/fixtures.ts";
import { fetchAllTickers, MAX_TICKER_PAGES } from "./tickers.ts";

describe("fetchAllTickers", () => {
  it.each(FIXTURE_COINS)("reads every recorded page for %s", async (coin) => {
    const meta = fixtureMeta(coin);
    const all = await loadFixture(coin);
    expect(all.tickers).toHaveLength(meta.tickers);
    expect(all.pagesRead).toBe(meta.pages_read);
    expect(all.hitPageCap).toBe(false);
  });

  it("asks for a second page when the first is exactly full (JTO: 100 tickers)", async () => {
    const all = await loadFixture("jito-governance-token");
    expect(all.tickers).toHaveLength(100);
    expect(all.pagesRead).toBe(2);
  });

  it("stops at the page cap if every page comes back full", async () => {
    const full = fixturePage("jupiter-exchange-solana", 1);
    expect(full.tickers).toHaveLength(100);
    const all = await fetchAllTickers("jupiter-exchange-solana", async () => full);
    expect(all.pagesRead).toBe(MAX_TICKER_PAGES);
    expect(all.hitPageCap).toBe(true);
  });

  it("stops at a lower cap when given one, as the wallet does", async () => {
    const full = fixturePage("jupiter-exchange-solana", 1);
    const all = await fetchAllTickers("jupiter-exchange-solana", async () => full, 3);
    expect(all.pagesRead).toBe(3);
    expect(all.tickers).toHaveLength(300);
    expect(all.hitPageCap).toBe(true);
  });
});
