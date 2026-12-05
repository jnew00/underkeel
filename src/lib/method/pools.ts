// Matches Solana DEX tickers to pools. DEX tickers carry the pair's mints (uppercased)
// but no pool address; the onchain pools endpoint has addresses, reserves and volume.
import type { PoolCheckView } from "../api.ts";
import type { PoolInfo } from "../coingecko/pools.ts";
import type { ClassifiedTicker } from "./classify.ts";
import type { Venue, VenueMap } from "./venues.ts";

/**
 * CoinGecko's DEX ticker depth is 2% of the pool's reserve_in_usd: 2.00% ± 0.02 on every
 * matched pool of six tokens on 3 Dec 2026, across Orca, Raydium, Raydium CLMM, Meteora and
 * ZeroFi. That makes reserve the strongest match signal; volume breaks ties.
 */
export const DEX_DEPTH_SHARE_OF_RESERVE = 0.02;
/** Largest relative gap between depth ÷ 2% and the pool's reserve for a match. */
const MAX_RESERVE_GAP = 0.1;

const pairKey = (a: string, b: string) => [a.toUpperCase(), b.toUpperCase()].sort().join("/");
const gap = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b);

/**
 * The onchain DEX id of a ticker's market.identifier. Most are the same; a pool on another
 * DEX never matches, even with the same pair and a similar reserve.
 */
const POOL_DEX: Record<string, string> = { raydium2: "raydium" };
export const poolDexOf = (identifier: string) => POOL_DEX[identifier] ?? identifier;

/** Each ticker gets at most one pool of its own DEX and each pool at most one ticker, deepest tickers first. */
export function matchPools(tickers: ClassifiedTicker[], pools: PoolInfo[]): Map<ClassifiedTicker, PoolInfo> {
  const free = new Set(pools);
  const out = new Map<ClassifiedTicker, PoolInfo>();
  const ordered = [...tickers].sort((a, b) => (b.sellDepthUsd ?? 0) - (a.sellDepthUsd ?? 0));
  for (const c of ordered) {
    if (!c.sellDepthUsd) continue;
    const pair = pairKey(c.ticker.base, c.ticker.target);
    const dex = poolDexOf(c.ticker.market.identifier);
    const reserve = c.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE;
    let best: PoolInfo | null = null;
    let bestScore = Infinity;
    for (const p of free) {
      if (p.dexId !== dex || pairKey(...p.mints) !== pair || !p.reserveUsd) continue;
      const reserveGap = gap(reserve, p.reserveUsd);
      if (reserveGap > MAX_RESERVE_GAP) continue;
      const score = reserveGap + (p.volumeUsd !== null ? gap(c.volumeUsd, p.volumeUsd) / 2 : 0.5);
      if (score < bestScore) {
        best = p;
        bestScore = score;
      }
    }
    if (best) {
      out.set(c, best);
      free.delete(best);
    }
  }
  return out;
}

/**
 * A constant-product pool's ±2% sell depth as a share of reserve: selling d into a token
 * side x lowers the price by (x/(x+d))², so 2% takes d = x(1/√0.98 − 1), and x is half the reserve.
 */
export const CP_DEPTH_SHARE_OF_RESERVE = (1 / Math.sqrt(0.98) - 1) / 2;

/**
 * Gives each pool venue its latest converged Jupiter check (R7). `checks` is newest first and
 * may hold failed attempts; a failed attempt does not hide an earlier measurement. Returns a new map.
 */
export function withChecks(map: VenueMap, checks: PoolCheckView[]): VenueMap {
  const ok = new Map<string, PoolCheckView>();
  for (const c of checks) {
    if (c.status === "ok" && c.jupiterUsd !== null && c.reportedUsd > 0 && !ok.has(c.pool)) ok.set(c.pool, c);
  }
  return {
    ...map,
    venues: map.venues.map((v) => {
      const c = ok.get(v.id);
      return c ? { ...v, check: { reportedUsd: c.reportedUsd, jupiterUsd: c.jupiterUsd!, checkedAt: c.checkedAt } } : v;
    }),
  };
}

/**
 * A venue's depth in the counted view. Exchanges count as reported. A pool with a check counts
 * CoinGecko's current figure times the check's Jupiter ÷ CoinGecko ratio (a check can be 48 h old).
 * A pool without one counts the constant-product estimate: 0.51% of its reserve, or of depth ÷ 2%
 * when no pool matched. That understates concentrated-liquidity pools, and overstates a pool whose
 * funds are mostly the token itself (Jupiter checks have measured some at a fourteenth of it).
 */
export function countedDepth(v: Venue): { usd: number; source: "reported" | "measured" | "estimated" } {
  if (v.type !== "solana_pool") return { usd: v.sellDepthUsd, source: "reported" };
  if (v.check) return { usd: v.sellDepthUsd * (v.check.jupiterUsd / v.check.reportedUsd), source: "measured" };
  const reserve = v.pool?.reserveUsd ?? v.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE;
  return { usd: CP_DEPTH_SHARE_OF_RESERVE * reserve, source: "estimated" };
}
