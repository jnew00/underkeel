// Matches Solana DEX tickers to pools. DEX tickers carry the pair's mints (uppercased)
// but no pool address; the onchain pools endpoint has addresses, reserves and volume.
import type { PoolInfo } from "../coingecko/pools.ts";
import type { ClassifiedTicker } from "./classify.ts";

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

/** Each ticker gets at most one pool and each pool at most one ticker, deepest tickers first. */
export function matchPools(tickers: ClassifiedTicker[], pools: PoolInfo[]): Map<ClassifiedTicker, PoolInfo> {
  const free = new Set(pools);
  const out = new Map<ClassifiedTicker, PoolInfo>();
  const ordered = [...tickers].sort((a, b) => (b.sellDepthUsd ?? 0) - (a.sellDepthUsd ?? 0));
  for (const c of ordered) {
    if (!c.sellDepthUsd) continue;
    const pair = pairKey(c.ticker.base, c.ticker.target);
    const reserve = c.sellDepthUsd / DEX_DEPTH_SHARE_OF_RESERVE;
    let best: PoolInfo | null = null;
    let bestScore = Infinity;
    for (const p of free) {
      if (pairKey(...p.mints) !== pair || !p.reserveUsd) continue;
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
