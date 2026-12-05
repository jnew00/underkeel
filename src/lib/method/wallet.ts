// Wallet ranking (R5, PRD method step 7): each holding's position value against the depth of its
// Solana pools, a day's trading there, and the depth left without the largest pool. Ratios above 1
// are flagged.
import type { WalletHolding, WalletReport } from "../api.ts";
import type { WalletBalance } from "../coingecko/types.ts";
import { cleanLabel } from "../format.ts";
import { TARGET_SHORTFALL } from "./crosscheck.ts";
import { dependence, type Dependence } from "./dependence.ts";
import { daysToExit } from "./exit.ts";
import { knockOut } from "./knockout.ts";
import { totalDepth, venuesInView, type DepthView, type Venue } from "./venues.ts";

type Unranked = (WalletReport & { ok: true })["unranked"][number];

/** Splits balances (largest first) into the first `max` with a CoinGecko coin, and the rest. */
export function pickHoldings(balances: WalletBalance[], max: number) {
  const picked: Omit<WalletHolding, "map" | "partial">[] = [];
  const unranked: Unranked[] = [];
  for (const b of balances) {
    const row = {
      mint: b.address,
      name: cleanLabel(b.name),
      symbol: cleanLabel(b.symbol, 20),
      valueUsd: b.value_usd === null ? null : Number(b.value_usd),
      balanceRaw: b.balance_raw,
    };
    if (!b.coingecko_coin_id) unranked.push({ ...row, reason: "no_coin" });
    else if (picked.length >= max) unranked.push({ ...row, reason: "limit" });
    else picked.push({ ...row, coinId: b.coingecko_coin_id });
  }
  return { picked, unranked };
}

/**
 * A quote for selling a whole position that returns this close to its value shows the sale moves
 * the price no more than 2%: a sale that moves a pool 2% returns about 1% under the price
 * (`TARGET_SHORTFALL`), the same definition as the depth. It is a measurement, so it overrides a
 * pool-depth figure that says the position does not fit: most pool depths are estimates, and
 * Jupiter routes through pools CoinGecko's tickers do not list. A quote well above the value says
 * the value's price is off, so it proves nothing either way.
 */
export const QUOTE_FITS_WITHIN = TARGET_SHORTFALL;

export function quoteFits(valueUsd: number | null, quoteUsd: number): boolean {
  return valueUsd !== null && valueUsd > 0 && Math.abs(quoteUsd / valueUsd - 1) <= QUOTE_FITS_WITHIN;
}

export type WalletSort = "exit" | "dependence";

export interface HoldingRow {
  holding: WalletHolding;
  /** False when the venue map could not be read. */
  read: boolean;
  /** Depth in the view in Solana pools, where a wallet sells. */
  poolsUsd: number;
  /** Depth in the view on exchanges, which need an account there. */
  exchangesUsd: number;
  /** Largest Solana pool in the view; null when no pool has depth. */
  top: Venue | null;
  /** Dependence on one pool, over the Solana pools alone; null when no pool has depth. */
  dependence: Dependence | null;
  /** Position value ÷ pool depth; Infinity when the depth is all on exchanges; null when there is no depth or value. */
  nowRatio: number | null;
  /** Days to sell the position at a tenth of the pools' 24h trading; null when value is unknown or nothing traded. */
  exitDays: number | null;
  /** Position value ÷ pool depth without the largest pool; Infinity when nothing is left; null when there is no depth or value. */
  exitRatio: number | null;
  flagged: boolean;
}

/**
 * Each holding against the Solana pools of its token: a wallet sells there, and the sell-now quote
 * is routed there. Exchange depth is carried beside it, not counted in the ratios.
 */
export function rankHoldings(holdings: WalletHolding[], view: DepthView, sort: WalletSort): HoldingRow[] {
  const rows = holdings.map((holding): HoldingRow => {
    const venues = holding.map ? venuesInView(holding.map, view) : [];
    const pools = venues.filter((v) => v.type === "solana_pool");
    const dep = dependence(pools);
    const top = dep ? pools.find((v) => v.id === dep.topVenueId)! : null;
    const ko = knockOut(pools, top ? [top.id] : []);
    const exchangesUsd = totalDepth(venues.filter((v) => v.type === "exchange"));
    let nowRatio: number | null = null;
    let exitDays: number | null = null;
    let exitRatio: number | null = null;
    if (holding.valueUsd !== null && (ko.totalUsd > 0 || exchangesUsd > 0)) {
      nowRatio = ko.totalUsd > 0 ? holding.valueUsd / ko.totalUsd : Infinity;
      exitDays = daysToExit(holding.valueUsd, pools.reduce((n, v) => n + v.volumeUsd, 0));
      exitRatio = ko.survivingUsd > 0 ? holding.valueUsd / ko.survivingUsd : Infinity;
    }
    return {
      holding,
      read: holding.map !== null,
      poolsUsd: ko.totalUsd,
      exchangesUsd,
      top,
      dependence: dep,
      nowRatio,
      exitDays,
      exitRatio,
      flagged: exitRatio !== null && exitRatio > 1,
    };
  });
  // Rows without a figure for the sort key go last, largest position first.
  const key = (r: HoldingRow) => (sort === "exit" ? r.exitRatio : (r.dependence?.score ?? null));
  return rows.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === null || kb === null) return ka === kb ? (b.holding.valueUsd ?? 0) - (a.holding.valueUsd ?? 0) : ka === null ? 1 : -1;
    return kb - ka || (b.holding.valueUsd ?? 0) - (a.holding.valueUsd ?? 0);
  });
}
