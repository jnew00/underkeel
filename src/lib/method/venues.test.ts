import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, fixturePools, loadFixture, unlistedPools } from "../../test/fixtures.ts";
import { toPools } from "../coingecko/pools.ts";
import { classifyTicker } from "./classify.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE } from "./pools.ts";
import { buildVenueMap, poolsVenueMap, QUOTE_MINTS, totalDepth, venuesInView, type VenueMap } from "./venues.ts";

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

describe("poolsVenueMap", () => {
  const CHILLDOG = "ANjRuevRdLus8uMfNxgjFDs1jTwxi2LS7Hcj7n3jpump";

  it("a token with no coin page: one pool venue per pool against SOL, USDC or USDT, estimated from its reserve", () => {
    const res = unlistedPools(CHILLDOG);
    const pools = toPools(res);
    const map = poolsVenueMap(CHILLDOG, "CHILLDOG", pools);
    expect(map.unlisted).toEqual({ poolsSkipped: 0 });
    expect(map.venues.map((v) => v.id)).toEqual(pools.map((p) => p.address));
    const [v] = map.venues;
    expect(v.type).toBe("solana_pool");
    expect(v.name).toBe(`Raydium CHILLDOG / SOL · ${pools[0].address.slice(0, 4)}`);
    expect(v.sellDepthUsd).toBeCloseTo(DEX_DEPTH_SHARE_OF_RESERVE * Number(res.data[0].attributes.reserve_in_usd), 9);
    expect(v.idle).toBe(false);
    const [counted] = venuesInView(map, "counted");
    expect(counted.depthSource).toBe("estimated");
    expect(counted.sellDepthUsd).toBeCloseTo(CP_DEPTH_SHARE_OF_RESERVE * Number(res.data[0].attributes.reserve_in_usd), 9);
  });

  it("leaves out pools with no reserve and pools against another token (kamino's recorded pools)", () => {
    const mint = "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS";
    const pools = toPools(fixturePools("kamino"));
    const map = poolsVenueMap(mint, "Kamino", pools);
    const kept = pools.filter((p) => (p.reserveUsd ?? 0) > 0 && p.mints.some((m) => m !== mint && QUOTE_MINTS.has(m)));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(pools.length);
    expect(map.venues).toHaveLength(kept.length);
    expect(map.unlisted!.poolsSkipped).toBe(pools.length - kept.length);
    expect(totalDepth(map.venues)).toBeCloseTo(kept.reduce((n, p) => n + DEX_DEPTH_SHARE_OF_RESERVE * p.reserveUsd!, 0), 6);
  });
});
