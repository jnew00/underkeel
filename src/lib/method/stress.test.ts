import { describe, expect, it } from "vitest";
import { toPools } from "../coingecko/pools.ts";
import type { WalletHolding } from "../api.ts";
import { FIXTURE_COINS, fixturePools, loadFixture, unlistedPools, walletBalances } from "../../test/fixtures.ts";
import { exitRoutes } from "./exit.ts";
import { headline } from "./headline.ts";
import { pickVenues, stress, stressWallet } from "./stress.ts";
import { buildVenueMap, poolsVenueMap, venuesInView } from "./venues.ts";
import { pickHoldings, rankHoldings } from "./wallet.ts";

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
  it("removes nothing unless asked, and still gives the depth left without the largest", async () => {
    const report = await kamino();
    const s = stress(report, "none", 100_000, "https://u.test");
    if (!s.ok) throw new Error(s.message);
    const h = headline(report.map, "counted");
    expect(s.result.failed.venues).toEqual([]);
    expect(s.result.failed.depthLeftUsd).toBe(s.result.depth.totalUsd);
    expect(s.result.sale!.everyVenueLeft.depthUsd).toBe(s.result.depth.totalUsd);
    expect(s.result.dependence!.depthLeftWithoutLargestUsd).toBe(Math.round(h.survivingUsd));
    expect(s.result.page).toBe("https://u.test/token/kamino?sell=100000");
  });
});

describe("stress_wallet", () => {
  it("ranks the holdings as the wallet page does, with each one's pool figures and page", async () => {
    // The recorded exchange hot wallet, its holdings whose tickers are recorded, with their real venue maps.
    const address = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
    const { picked } = pickHoldings(walletBalances(address).data.attributes.balances, 20);
    const holdings: WalletHolding[] = await Promise.all(
      picked
        .filter((p) => FIXTURE_COINS.includes(p.coinId))
        .map(async (p) => {
          const all = await loadFixture(p.coinId);
          return { ...p, map: buildVenueMap(p.coinId, all.name, all.tickers, toPools(fixturePools(p.coinId))), partial: all.hitPageCap };
        }),
    );
    const failed: WalletHolding = { ...holdings[0], coinId: "failed-read", map: null };
    const s = stressWallet({ ok: true, address, fetchedAt: "", holdings: [...holdings, failed], unranked: [], unread: 0 }, "https://u.test");
    const rows = rankHoldings(holdings, "counted", "exit");
    // A holding whose venues failed to load has no figures, not zero depth.
    expect(s.result.holdings.find((h) => h.coinId === "failed-read")).toMatchObject({ read: false, poolDepthUsd: null, largerThanPoolDepth: null });
    expect(s.result.counts.coinPage.venuesNotRead).toBe(1);

    expect(s.result.holdings.map((h) => h.coinId)).toEqual([...rows.map((r) => r.holding.coinId), "failed-read"]);
    const [first] = s.result.holdings;
    expect(first.page).toBe(`https://u.test/token/${rows[0].holding.coinId}?sell=${Math.round(rows[0].holding.valueUsd!)}&held=${Math.round(rows[0].holding.valueUsd!)}`);
    // A holding with pool depth gives its ratio; one whose depth is all on exchanges (Infinity) gives null.
    const i = rows.findIndex((r) => r.nowRatio !== null && Number.isFinite(r.nowRatio));
    expect(s.result.holdings[i].poolDepthUsd).toBe(Math.round(rows[i].poolsUsd));
    expect(s.result.holdings[i].positionToPoolDepth).toBe(Math.round(rows[i].nowRatio! * 100) / 100);
    const j = rows.findIndex((r) => r.nowRatio === Infinity);
    if (j >= 0) expect(s.result.holdings[j].positionToPoolDepth).toBeNull();
    expect(s.result.counts.coinPage.largerThanPoolDepth).toBe(rows.filter((r) => r.nowRatio !== null && r.nowRatio > 1).length);
    expect(s.result.counts.coinPage.largerThanDepthWithoutLargestPool).toBe(rows.filter((r) => r.flagged).length);
    // No Jupiter checks in this fixture: every pool is the reserve estimate, and the note says so.
    expect(s.result.counts.poolDepthMostlyMeasured).toBe(0);
    expect(s.summary).toContain(`The pool depth of all ${s.result.counts.withPoolDepth} holdings with pools is mostly estimated`);
    expect(s.summary).toContain("Least room first:");
    const capped = stressWallet({ ok: true, address, fetchedAt: "", holdings: [{ ...holdings[0], partial: true }], unranked: [], unread: 0 }, "https://u.test");
    expect(capped.result.notes).toContain(`The ticker page cap was reached for ${holdings[0].symbol.toUpperCase()}: its totals may be incomplete.`);
    expect(s.summary).toContain("Data by Coingecko API");
  });
});
