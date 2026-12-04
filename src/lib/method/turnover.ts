// Which exchange books count toward counted depth.
//
// trust_score is null on every ticker (1,005 of 1,005 recorded across ten Solana tokens), so the
// one test is turnover: depth ÷ 24h volume, the days of trading the book equals. An exchange
// whose book is no larger than a day of its own trading is active and counts at its reported
// depth. A larger book is idle: left out of counted depth, with its ratio shown. Idle describes
// the book and does not judge the exchange; a real book on a quiet pair is idle too (Kraken's
// KMNO book was 2.9 days of its trading on 4 Dec). Solana pools are not tested this way: their
// depth is measured through Jupiter or estimated from the funds in the pool (pools.ts).
//
// Why one day: venues that are plainly real (Kraken, Coinbase, OKX, KuCoin,
// MEXC) reach 0.8-1.4x on thinner coins, so a tighter ratio starts removing
// them. Looser, BTCC (0.3-5.8x) returns as the top venue: for RAY at 1.5x
// (54%), and for RAY and JUP at 2x (51%, 55%). CEX.IO (1,290-10,587x), Bybit EU (4.8-231x) and most KCEX figures
// (up to 35x) fail at any of these ratios.

export const MAX_DAYS_OF_TRADING = 1;

/** An exchange book larger than MAX_DAYS_OF_TRADING of the exchange's own trading, or with no trading. */
export function isIdle(sellDepthUsd: number, volumeUsd: number): boolean {
  return !(volumeUsd > 0) || sellDepthUsd > MAX_DAYS_OF_TRADING * volumeUsd;
}
