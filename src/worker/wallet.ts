import type { WalletHolding, WalletReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import type { WalletBalance, WalletBalances } from "../lib/coingecko/types.ts";
import { BALANCES_PER_PAGE, walletQuery } from "../lib/coingecko/wallet.ts";
import { pickHoldings } from "../lib/method/wallet.ts";
import { tokenReport } from "./token.ts";

/** Holdings ranked per wallet. Each costs one or two ticker calls unless cached (token.ts). */
export const MAX_RANKED = 20;
const MAX_BALANCE_PAGES = 3;

/** R5: SPL holdings worth $1 or more (1 to 3 calls), then the venue map of the largest MAX_RANKED with a CoinGecko coin. */
export async function walletReport(key: string, address: string): Promise<WalletReport> {
  // Largest first: stop once MAX_RANKED holdings have a coin, or after MAX_BALANCE_PAGES.
  const balances: WalletBalance[] = [];
  let total = 0;
  try {
    for (let page = 1; page <= MAX_BALANCE_PAGES; page++) {
      const a = (await cgGet<WalletBalances>(key, `/onchain/wallets/${address}/balances`, walletQuery(page))).data.attributes;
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
      const r = await tokenReport(key, p.coinId, p.mint);
      return { ...p, map: r.ok ? { ...r.map, excluded: [] } : null, partial: r.ok && r.hitPageCap };
    }),
  );
  return {
    ok: true,
    address,
    fetchedAt: new Date().toISOString(),
    holdings,
    unranked,
    unread: Math.max(0, total - balances.length),
  };
}
