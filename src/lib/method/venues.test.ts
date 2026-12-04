import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, loadFixture } from "../../test/fixtures.ts";
import { classifyTicker } from "./classify.ts";
import { buildVenueMap, totalDepth, venuesInView, type VenueMap } from "./venues.ts";

async function mapFor(coin: string): Promise<VenueMap> {
  const all = await loadFixture(coin);
  return buildVenueMap(coin, all.name, all.tickers);
}

describe("buildVenueMap on every fixture", () => {
  it.each(FIXTURE_COINS)("%s: rows sum to the total and every ticker is counted or listed", async (coin) => {
    const all = await loadFixture(coin);
    const map = buildVenueMap(coin, all.name, all.tickers);

    const counted = all.tickers.length - map.excluded.length;
    expect(map.venues.reduce((n, v) => n + v.pairs.length, 0)).toBe(counted);

    for (const view of ["quoted", "counted"] as const) {
      const vs = venuesInView(map, view);
      const rowSum = vs.reduce((a, v) => a + v.sellDepthUsd, 0);
      expect(rowSum).toBeCloseTo(totalDepth(vs), 6);
    }

    // Stale and anomalous tickers never reach a venue and are always listed.
    const flagged = all.tickers.filter((t) => t.is_stale || t.is_anomaly).length;
    const listed = map.excluded.filter((e) => e.reasons.includes("stale") || e.reasons.includes("anomaly")).length;
    expect(listed).toBe(flagged);

    // One row per venue identifier.
    expect(new Set(map.venues.map((v) => v.id)).size).toBe(map.venues.length);
  });
});

// Expected values come from an independent Python reduction of the same fixtures.
describe("pinned values", () => {
  it("kamino", async () => {
    const map = await mapFor("kamino");
    expect(map.tickerCount).toBe(56);
    expect(map.excluded).toHaveLength(15);
    // 27 exchanges and 10 Solana pools (each DEX ticker is its own pool).
    expect(map.venues).toHaveLength(37);
    expect(totalDepth(map.venues)).toBeCloseTo(2848786.14, 1);
    expect(map.venues[0].id).toBe("btcc");
    expect(map.venues[0].sellDepthUsd).toBeCloseTo(1616763.99, 1);
    const counted = venuesInView(map, "counted");
    expect(counted).toHaveLength(28);
    expect(totalDepth(counted)).toBeCloseTo(586373.32, 1);
    expect(counted[0].id).toBe("binance");
    const dex = map.venues.filter((v) => v.type === "solana_pool");
    expect(totalDepth(dex)).toBeCloseTo(32152.28, 1);
  });

  it("raydium", async () => {
    const map = await mapFor("raydium");
    expect(totalDepth(map.venues)).toBeCloseTo(5308071.41, 1);
    expect(totalDepth(venuesInView(map, "counted"))).toBeCloseTo(1705940.03, 1);
    // Split into pools, Raydium's own pools no longer outrank the largest exchange.
    expect(venuesInView(map, "counted")[0].id).toBe("hotcoin_global");
    expect(totalDepth(map.venues.filter((v) => v.type === "solana_pool"))).toBeCloseTo(263564.07, 1);
  });

  it("BTCC on kamino is idle (depth above a day of trading); pools are never idle", async () => {
    const map = await mapFor("kamino");
    const btcc = map.venues.find((v) => v.id === "btcc")!;
    expect(btcc.idle).toBe(true);
    expect(btcc.depthToVolume!).toBeGreaterThan(5);
    expect(map.venues.filter((v) => v.type === "solana_pool").every((v) => !v.idle)).toBe(true);
  });
});

describe("classifyTicker", () => {
  it("uses the up-side figure when the coin is the quote asset", async () => {
    const all = await loadFixture("popcat");
    const t = all.tickers.find((x) => x.coin_id !== "popcat" && x.target_coin_id === "popcat" && x.cost_to_move_up_usd != null);
    expect(t).toBeDefined();
    const c = classifyTicker(t!, "popcat");
    expect(c.side).toBe("target");
    expect(c.sellDepthUsd).toBe(t!.cost_to_move_up_usd);
  });

  it("reads uppercased Solana mints as Solana DEX tickers and EVM pairs as other-chain", async () => {
    const all = await loadFixture("bonk");
    const kinds = all.tickers.map((t) => [t.market.identifier, classifyTicker(t, "bonk").kind] as const);
    expect(kinds).toContainEqual(["orca", "solana_dex"]);
    expect(kinds).toContainEqual(["pancakeswap-v3-bsc", "other_chain_dex"]);
    expect(kinds).toContainEqual(["binance", "exchange"]);
  });

  it("an all-depthless ticker set leaves no venues, so depth is unavailable rather than zero", async () => {
    const all = await loadFixture("jupiter-exchange-solana");
    const noDepth = all.tickers.filter((t) => t.cost_to_move_down_usd == null && t.coin_id === "jupiter-exchange-solana");
    expect(noDepth.length).toBeGreaterThan(0);
    const map = buildVenueMap("jupiter-exchange-solana", all.name, noDepth);
    expect(map.venues).toHaveLength(0);
    expect(map.excluded.every((e) => e.reasons.includes("no_depth"))).toBe(true);
  });
});
