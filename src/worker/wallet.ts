import type { WalletHolding, WalletReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import type { WalletBalance, WalletBalances } from "../lib/coingecko/types.ts";
import { BALANCES_PER_PAGE, walletQuery } from "../lib/coingecko/wallet.ts";
import { pickHoldings } from "../lib/method/wallet.ts";
import { tokenReport, unlistedReport } from "./token.ts";

/** Holdings ranked per wallet. Each costs one or two ticker calls unless cached (token.ts). */
export const MAX_RANKED = 20;
/** Holdings with no CoinGecko coin that are assessed from their pools, largest first (1 call each). */
const MAX_UNLISTED = 20;
const MAX_BALANCE_PAGES = 3;
/** Ticker pages read per holding (300 tickers, largest volume first); one that fills them is marked partial. */
const HOLDING_TICKER_PAGES = 3;
// Someone is waiting on the page: a 429 is retried once, not for 30 s.
const QUICK = { quick: true };

/**
 * R5: SPL holdings worth $1 or more (1 to 3 calls), then the venue map of the largest MAX_RANKED
 * with a CoinGecko coin (up to HOLDING_TICKER_PAGES ticker pages each), and the pools of the
 * largest MAX_UNLISTED without one.
 */
export async function walletReport(key: string, address: string): Promise<WalletReport> {
  // Largest first: stop once MAX_RANKED holdings have a coin, or after MAX_BALANCE_PAGES.
  const balances: WalletBalance[] = [];
  let total = 0;
  try {
    for (let page = 1; page <= MAX_BALANCE_PAGES; page++) {
      const a = (await cgGet<WalletBalances>(key, `/onchain/wallets/${address}/balances`, walletQuery(page), QUICK)).data.attributes;
      total = a.total_holdings;
      balances.push(...a.balances);
      if (a.balances.length < BALANCES_PER_PAGE || balances.length >= total) break;
      if (balances.filter((b) => b.coingecko_coin_id).length >= MAX_RANKED) break;
    }
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }

  const { picked, unranked } = pickHoldings(balances, MAX_RANKED);

  const holdings: WalletHolding[] = await Promise.all(
    picked.map(async (p) => {
      const r = await tokenReport(key, p.coinId, p.mint, { ...QUICK, maxPages: HOLDING_TICKER_PAGES });
      return { ...p, map: r.ok ? { ...r.map, excluded: [] } : null, partial: r.ok && r.hitPageCap };
    }),
  );
  // Tokens CoinGecko has no coin page for (most memecoins): assessed from their pools alone.
  const noCoin = unranked.filter((u) => u.reason === "no_coin").slice(0, MAX_UNLISTED);
  const fromPools = await Promise.all(
    noCoin.map(async (u): Promise<WalletHolding | null> => {
      const r = await unlistedReport(key, u.mint, QUICK);
      if (!r.ok) return null;
      const { reason: _, ...row } = u;
      return { ...row, coinId: u.mint, map: r.map, partial: false, unlisted: true };
    }),
  );
  const unlisted = fromPools.filter((h) => h !== null);
  const assessed = new Set(unlisted.map((h) => h.mint));
  return {
    ok: true,
    address,
    fetchedAt: new Date().toISOString(),
    holdings: [...holdings, ...unlisted],
    unranked: unranked.filter((u) => !assessed.has(u.mint)),
    unread: Math.max(0, total - balances.length),
  };
}
