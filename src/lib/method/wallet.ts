// Wallet ranking (R5, PRD method step 7): each holding's position value against its depth, a day's
// trading, and the depth that survives losing its top venue. Ratios above 1 are flagged.
import type { WalletHolding, WalletReport } from "../api.ts";
import type { WalletBalance } from "../coingecko/types.ts";
import { daysToExit } from "./exit.ts";
import { headline, type Headline } from "./headline.ts";
import { venuesInView, type DepthView } from "./venues.ts";

type Unranked = (WalletReport & { ok: true })["unranked"][number];

/** Splits balances (largest first) into the first `max` with a CoinGecko coin, and the rest. */
export function pickHoldings(balances: WalletBalance[], max: number) {
  const picked: Omit<WalletHolding, "map" | "partial">[] = [];
  const unranked: Unranked[] = [];
  for (const b of balances) {
    const row = {
      mint: b.address,
      name: b.name,
      symbol: b.symbol,
      valueUsd: b.value_usd === null ? null : Number(b.value_usd),
      balanceRaw: b.balance_raw,
    };
    if (!b.coingecko_coin_id) unranked.push({ ...row, reason: "no_coin" });
    else if (picked.length >= max) unranked.push({ ...row, reason: "limit" });
    else picked.push({ ...row, coinId: b.coingecko_coin_id });
  }
  return { picked, unranked };
}

export type WalletSort = "exit" | "dependence";

export interface HoldingRow {
  holding: WalletHolding;
  /** Null when the venue map could not be read. */
  h: Headline | null;
  /** Position value ÷ depth in the view; null when depth or value is unknown. */
  nowRatio: number | null;
  /** Days to sell the position at a tenth of the view's 24h trading; null when value is unknown or nothing traded. */
  exitDays: number | null;
  /** Position value ÷ surviving depth; Infinity when nothing survives; null when depth or value is unknown. */
  exitRatio: number | null;
  flagged: boolean;
}

export function rankHoldings(holdings: WalletHolding[], view: DepthView, sort: WalletSort): HoldingRow[] {
  const rows = holdings.map((holding): HoldingRow => {
    const h = holding.map ? headline(holding.map, view) : null;
    let nowRatio: number | null = null;
    let exitDays: number | null = null;
    let exitRatio: number | null = null;
    if (h?.dependence && holding.map && holding.valueUsd !== null) {
      nowRatio = holding.valueUsd / h.totalUsd;
      exitDays = daysToExit(holding.valueUsd, venuesInView(holding.map, view).reduce((n, v) => n + v.volumeUsd, 0));
      exitRatio = h.survivingUsd > 0 ? holding.valueUsd / h.survivingUsd : Infinity;
    }
    return { holding, h, nowRatio, exitDays, exitRatio, flagged: exitRatio !== null && exitRatio > 1 };
  });
  // Rows without a figure for the sort key go last, largest position first.
  const key = (r: HoldingRow) => (sort === "exit" ? r.exitRatio : (r.h?.dependence?.score ?? null));
  return rows.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === null || kb === null) return ka === kb ? (b.holding.valueUsd ?? 0) - (a.holding.valueUsd ?? 0) : ka === null ? 1 : -1;
    return kb - ka || (b.holding.valueUsd ?? 0) - (a.holding.valueUsd ?? 0);
  });
}
