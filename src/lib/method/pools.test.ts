import { describe, expect, it } from "vitest";
import { FIXTURE_COINS, fixturePools, jupiterFixtures, loadFixture } from "../../test/fixtures.ts";
import type { PoolCheckView } from "../api.ts";
import { toPools } from "../coingecko/pools.ts";
import { classifyTicker } from "./classify.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE, matchPools, withChecks } from "./pools.ts";
import { buildVenueMap, totalDepth, venuesInView } from "./venues.ts";

const upperPair = (a: string, b: string) => [a.toUpperCase(), b.toUpperCase()].sort();

describe("matchPools", () => {
  it.each(FIXTURE_COINS)("%s: one pool per ticker, same DEX and pair, reserve within 10% of depth ÷ 2%", async (coin) => {
    const all = await loadFixture(coin);
    const dex = all.tickers.map((t) => classifyTicker(t, coin)).filter((c) => c.kind === "solana_dex" && c.reasons.length === 0);
    const matched = matchPools(dex, toPools(fixturePools(coin)));
    expect(new Set(matched.values()).size).toBe(matched.size);
    for (const [c, p] of matched) {
      expect(upperPair(...p.mints)).toEqual(upperPair(c.ticker.base, c.ticker.target));
      expect(p.dexId).toBe(c.ticker.market.identifier === "raydium2" ? "raydium" : c.ticker.market.identifier);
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

describe("trusted pool depth", () => {
  it("is the PRD's constant-product share of reserve", () => {
    expect(CP_DEPTH_SHARE_OF_RESERVE).toBeCloseTo(0.0051, 4);
  });

  it("kamino: checked pools scale by Jupiter ÷ CoinGecko, others take 0.51% of reserve, exchanges unchanged", async () => {
    const all = await loadFixture("kamino");
    const checks: PoolCheckView[] = jupiterFixtures()
      .filter((f) => f.coin === "kamino" && f.result.status === "ok")
      .map((f) => ({
        pool: f.input.pool,
        checkedAt: f.recorded_at,
        reportedUsd: f.input.reportedUsd,
        jupiterUsd: f.result.status === "ok" ? f.result.jupiterUsd : null,
        status: f.result.status,
      }));
    expect(checks.length).toBeGreaterThan(0);
    const map = withChecks(buildVenueMap("kamino", all.name, all.tickers, toPools(fixturePools("kamino"))), checks);
    const byId = new Map(map.venues.map((v) => [v.id, v]));
    const trusted = venuesInView(map, "trusted");

    // Trust is decided on reported figures, so the same venues pass.
    expect(trusted.map((v) => v.id).sort()).toEqual(map.venues.filter((v) => v.trust.trusted).map((v) => v.id).sort());
    for (const v of trusted) {
      const r = byId.get(v.id)!;
      if (v.type === "exchange") expect(v.sellDepthUsd).toBe(r.sellDepthUsd);
      else if (r.check) {
        expect(v.depthSource).toBe("measured");
        expect(v.sellDepthUsd).toBeCloseTo(r.sellDepthUsd * (r.check.jupiterUsd / r.check.reportedUsd), 6);
      } else {
        expect(v.depthSource).toBe("estimated");
        const reserve = r.pool?.reserveUsd ?? r.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE;
        expect(v.sellDepthUsd).toBeCloseTo(CP_DEPTH_SHARE_OF_RESERVE * reserve, 6);
      }
    }
    expect(trusted.some((v) => v.depthSource === "measured")).toBe(true);
    expect(trusted.some((v) => v.depthSource === "estimated")).toBe(true);
    // Deepest first, and the map itself keeps CoinGecko's figures.
    for (let i = 1; i < trusted.length; i++) expect(trusted[i - 1].sellDepthUsd).toBeGreaterThanOrEqual(trusted[i].sellDepthUsd);
    expect(totalDepth(map.venues)).toBeCloseTo(totalDepth(buildVenueMap("kamino", all.name, all.tickers).venues), 6);
  });
});
