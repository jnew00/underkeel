// R7: a pool's ±2% sell depth measured from Jupiter quotes routed through that pool alone.
import type { JupiterQuote, Quoter } from "../jupiter.ts";

/**
 * Selling into a constant-product pool until its price is 2% lower gives an average
 * rate 1 - sqrt(0.98) ≈ 1.005% below a tiny sale's rate. The same holds within one
 * range of a concentrated-liquidity pool. So the depth is the sale whose average
 * rate is this far below the reference; fees cancel because both rates include them.
 */
export const TARGET_SHORTFALL = 1 - Math.sqrt(0.98);
const TOLERANCE = 0.05; // stop within ±5% of the target shortfall
const REFERENCE_USD = 20;
const MAX_QUOTES = 7;

export interface PoolCheckInput {
  pool: string;
  tokenMint: string;
  /** The pool's other token, which the sale receives. */
  quoteMint: string;
  decimals: number;
  priceUsd: number;
  /** CoinGecko's figure, used only to pick the first sale size. */
  reportedUsd: number;
  dexes: string[];
}

export type PoolCheck =
  | { status: "ok"; jupiterUsd: number; quotes: number }
  | { status: "other_route" | "no_route" | "unconverged"; quotes: number };

/** The whole quote went through `pool` in one leg. */
const onlyThrough = (q: JupiterQuote, pool: string) =>
  q.routePlan.length > 0 && q.routePlan.every((p) => p.swapInfo.ammKey === pool);

export async function checkPool(input: PoolCheckInput, quote: Quoter): Promise<PoolCheck> {
  let quotes = 0;
  const raw = (usd: number) => BigInt(Math.max(1, Math.round((usd / input.priceUsd) * 10 ** input.decimals)));
  const sell = async (usd: number) => {
    const amount = raw(usd);
    const q = await quote(input.tokenMint, input.quoteMint, amount, input.dexes);
    quotes++;
    if (!q) return { kind: "no_route" as const };
    if (!onlyThrough(q, input.pool)) return { kind: "other_route" as const };
    return { kind: "ok" as const, rate: Number(q.outAmount) / Number(amount) };
  };

  const ref = await sell(REFERENCE_USD);
  if (ref.kind !== "ok") return { status: ref.kind, quotes };

  // Start at the constant-product estimate: CoinGecko reports 2% of reserve, the formula 0.51%.
  let usd = input.reportedUsd / 4;
  let prev: { usd: number; shortfall: number } | null = null;
  let best: { usd: number; shortfall: number } | null = null;
  let converged = false;
  const distance = (s: number) => (s > 0 ? Math.abs(Math.log(s / TARGET_SHORTFALL)) : Infinity);
  while (quotes < MAX_QUOTES) {
    const r = await sell(usd);
    if (r.kind !== "ok") return { status: r.kind, quotes };
    const shortfall = 1 - r.rate / ref.rate;
    const point = { usd, shortfall };
    if (!best || distance(shortfall) < distance(best.shortfall)) best = point;
    if (Math.abs(shortfall - TARGET_SHORTFALL) <= TOLERANCE * TARGET_SHORTFALL) {
      converged = true;
      break;
    }
    usd = nextSize(prev, point);
    prev = point;
  }
  // No quote landed within tolerance: give no figure rather than stretch a distant point onto the target.
  if (!converged || !best) return { status: "unconverged", quotes };
  // Shortfall is close to proportional to size near the target; scale the nearest point onto it.
  return { status: "ok", jupiterUsd: best.usd * (TARGET_SHORTFALL / best.shortfall), quotes };
}

/** Secant step on log size against log shortfall; proportional on the first step; at most 10x either way. */
function nextSize(prev: { usd: number; shortfall: number } | null, cur: { usd: number; shortfall: number }) {
  if (!(cur.shortfall > 0)) return cur.usd * 4;
  let factor = TARGET_SHORTFALL / cur.shortfall;
  if (prev && prev.shortfall > 0 && prev.shortfall !== cur.shortfall) {
    const slope = Math.log(cur.shortfall / prev.shortfall) / Math.log(cur.usd / prev.usd);
    if (slope > 0.2 && slope < 5) factor = (TARGET_SHORTFALL / cur.shortfall) ** (1 / slope);
  }
  return cur.usd * Math.min(10, Math.max(0.1, factor));
}

/** True when the two depth figures are more than 25% apart (R7 shows both then). */
export const disagrees = (reportedUsd: number, jupiterUsd: number) =>
  Math.abs(reportedUsd - jupiterUsd) / Math.min(reportedUsd, jupiterUsd) > 0.25;
