// Trusted depth: which venues' reported depth we are willing to count.
//
// The PRD's provisional rule was "trust score green AND depth <= 24h volume".
// The 3 Dec trust probe and the recorded fixtures (1,005 tickers across ten
// Solana tokens) returned trust_score = null on every ticker, so the green
// condition carries no information and is dropped. The volume test stays.
//
// Why 1.0x volume: venues that are plainly real (Kraken, Coinbase, OKX, KuCoin,
// MEXC) reach 0.8-1.4x on thinner coins, so a tighter ratio starts removing
// them. Looser, BTCC (0.3-5.8x) returns as the top venue: for RAY at 1.5x
// (54%), and for RAY and JUP at 2x (51%, 55%). CEX.IO (1,290-10,587x), Bybit EU (4.8-231x) and most KCEX figures
// (up to 35x) fail at any of these ratios.

export const MAX_DEPTH_TO_VOLUME = 1.0;

export type TrustVerdict =
  | { trusted: true }
  | { trusted: false; reason: "no_volume" | "depth_exceeds_volume" };

export function trustVerdict(sellDepthUsd: number, volumeUsd: number): TrustVerdict {
  if (!(volumeUsd > 0)) return { trusted: false, reason: "no_volume" };
  if (sellDepthUsd > MAX_DEPTH_TO_VOLUME * volumeUsd) {
    return { trusted: false, reason: "depth_exceeds_volume" };
  }
  return { trusted: true };
}
