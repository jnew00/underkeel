import { describe, expect, it } from "vitest";
import { toPools } from "../coingecko/pools.ts";
import { fixturePools, loadFixture, unlistedPools } from "../../test/fixtures.ts";
import { exitRoutes } from "./exit.ts";
import { headline } from "./headline.ts";
import { pickVenues, stress } from "./stress.ts";
import { buildVenueMap, poolsVenueMap, venuesInView } from "./venues.ts";

async function listed(coin: string) {
  const k = await loadFixture(coin);
  const map = buildVenueMap(coin, k.name, k.tickers, toPools(fixturePools(coin)));
  return { ok: true as const, map, fetchedAt: "", pagesRead: 1, hitPageCap: false };
}
const kamino = () => listed("kamino").then((r) => ({ ...r, symbol: "kmno" }));

describe("stress_token", () => {
  it("gives the token page's counted figures for the largest venue and a sale", async () => {
    const report = await kamino();
    const s = stress(report, "largest", 100_000, "https://u.test");
    if (!s.ok) throw new Error(s.message);
    const h = headline(report.map, "counted");
    const venues = venuesInView(report.map, "counted");
    const [, pools, without] = exitRoutes(venues, new Set([h.top!.id]));

    expect(s.result.depth.totalUsd).toBe(Math.round(h.parts.countedUsd));
    expect(s.result.failed.venues.map((v) => v.id)).toEqual([h.top!.id]);
    expect(s.result.failed.depthLeftUsd).toBe(Math.round(h.survivingUsd));
    expect(s.result.sale!.solanaPoolsLeft.depthUsd).toBe(Math.round(pools.depthUsd));
    expect(s.result.sale!.everyVenueLeft.depthUsd).toBe(Math.round(without.depthUsd));
    expect(s.result.page).toBe(`https://u.test/token/kamino?ko=${h.top!.id}&sell=100000`);
    expect(s.summary).toContain("Data by Coingecko API");
  });

  it("names a venue by ID or name, a DEX by its pools, and explains a miss", async () => {
    const { map } = await kamino();
    const venues = venuesInView(map, "counted");
    expect(pickVenues(map.venues, venues, "Binance")).toEqual({ ok: true, ids: ["binance"] });
    const orca = venues.filter((v) => v.pool?.dexId === "orca").map((v) => v.id);
    expect(orca.length).toBeGreaterThan(1);
    expect(pickVenues(map.venues, venues, "orca")).toEqual({ ok: true, ids: orca });

    const idle = pickVenues(map.venues, venues, "btcc");
    expect(!idle.ok && idle.message).toContain("idle");
    const none = pickVenues(map.venues, venues, "nowhere");
    expect(!none.ok && none.message).toContain("binance");
  });
  it("knocks out a DEX's pools whether or not each was matched to its address", async () => {
    const { map } = await listed("raydium");
    const venues = venuesInView(map, "counted");
    const picked = pickVenues(map.venues, venues, "raydium");
    if (!picked.ok) throw new Error(picked.message);
    // Matched pools carry the onchain DEX ID; unmatched ones the ticker's market, raydium2. Raydium CLMM is another DEX.
    const raydium = venues.filter((v) => (v.pool ? v.pool.dexId === "raydium" : v.id.startsWith("raydium2:")));
    expect(raydium.some((v) => v.pool) && raydium.some((v) => !v.pool)).toBe(true);
    expect(picked.ids.sort()).toEqual(raydium.map((v) => v.id).sort());
  });

  it("leaves every venue in when a preset matches none, as the page does", () => {
    const mint = "ANjRuevRdLus8uMfNxgjFDs1jTwxi2LS7Hcj7n3jpump";
    const map = poolsVenueMap(mint, "CHILLDOG", toPools(unlistedPools(mint)));
    const s = stress({ ok: true, map, fetchedAt: "", pagesRead: 0, hitPageCap: false, mint }, "all_exchanges", 1_000, "https://u.test");
    if (!s.ok) throw new Error(s.message);
    expect(s.result.failed.venues).toEqual([]);
    expect(s.result.sale!.everyVenueLeft.depthUsd).toBe(s.result.depth.totalUsd);
  });
});
