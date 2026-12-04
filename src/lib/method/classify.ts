import type { Ticker } from "../coingecko/types.ts";

export type VenueType = "exchange" | "solana_pool";
export type TickerKind = "exchange" | "solana_dex" | "other_chain_dex";
export type ExcludeReason = "stale" | "anomaly" | "no_depth" | "other_chain";

// The tickers endpoint has no CEX/DEX field. Its docs say DEX tickers carry
// contract addresses as base/target (the default dex_pair_format), while
// exchange tickers carry short symbols. The recorded responses return those
// addresses UPPERCASED, so base58 case is lost and they cannot be used as
// mints directly. Uppercased base58 is [1-9A-Z]; EVM addresses fail on "0X".
// A Solana mint is 43-44 characters for almost every 32-byte key; requiring
// 39+ keeps out 34-character Tron addresses, which are also base58.
const SOLANA_ADDRESS_UPPER = /^[1-9A-Z]{39,44}$/;
const MAX_SYMBOL_LENGTH = 24;

export interface ClassifiedTicker {
  ticker: Ticker;
  kind: TickerKind;
  /** Which side of the pair is the coin being analysed. */
  side: "base" | "target";
  /** Cost in USD to push this coin's price down 2% on this ticker, if reported. */
  sellDepthUsd: number | null;
  volumeUsd: number;
  spreadPct: number | null;
  reasons: ExcludeReason[];
}

export function classifyTicker(t: Ticker, coinId: string): ClassifiedTicker {
  // When the coin is the quote asset (e.g. FWOG/POPCAT seen from POPCAT),
  // selling it pushes the pair price up, so the up-side figure is its sell depth.
  const side = t.coin_id === coinId ? "base" : "target";
  const coinSide = side === "base" ? t.base : t.target;

  let kind: TickerKind;
  if (t.base.length <= MAX_SYMBOL_LENGTH && t.target.length <= MAX_SYMBOL_LENGTH) kind = "exchange";
  else if (SOLANA_ADDRESS_UPPER.test(coinSide.toUpperCase())) kind = "solana_dex";
  else kind = "other_chain_dex";

  const raw = side === "base" ? t.cost_to_move_down_usd : t.cost_to_move_up_usd;
  const sellDepthUsd = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;

  const reasons: ExcludeReason[] = [];
  if (t.is_stale) reasons.push("stale");
  if (t.is_anomaly) reasons.push("anomaly");
  if (kind === "other_chain_dex") reasons.push("other_chain");
  if (sellDepthUsd === null) reasons.push("no_depth");

  return {
    ticker: t,
    kind,
    side,
    sellDepthUsd,
    volumeUsd: t.converted_volume?.usd ?? 0,
    spreadPct: t.bid_ask_spread_percentage ?? null,
    reasons,
  };
}

/** Pair label: symbols for exchanges, coin IDs for DEX tickers (whose base/target are addresses). */
export function pairLabel(c: ClassifiedTicker): string {
  const t = c.ticker;
  if (c.kind === "exchange") return `${t.base}/${t.target}`;
  return `${t.coin_id}/${t.target_coin_id ?? short(t.target)}`;
}

const short = (s: string) => (s.length > 10 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s);
