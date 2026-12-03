import type { WalletHolding, WalletReport } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import type { WalletBalances } from "../lib/coingecko/types.ts";
import { walletQuery } from "../lib/coingecko/wallet.ts";
import { pickHoldings } from "../lib/method/wallet.ts";
import { tokenReport } from "./token.ts";

/** Holdings ranked per wallet. Each costs one or two ticker calls unless cached (token.ts). */
export const MAX_RANKED = 20;

/** R5: SPL holdings worth $1 or more (1 call), then the venue map of the largest MAX_RANKED with a CoinGecko coin. */
export async function walletReport(key: string, address: string): Promise<WalletReport> {
  let res: WalletBalances;
  try {
    res = await cgGet<WalletBalances>(key, `/onchain/wallets/${address}/balances`, walletQuery());
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }

  const { picked, unranked } = pickHoldings(res.data.attributes.balances, MAX_RANKED);

  const holdings: WalletHolding[] = await Promise.all(
    picked.map(async (p) => {
      const r = await tokenReport(key, p.coinId);
      return { ...p, map: r.ok ? { ...r.map, excluded: [] } : null, partial: r.ok && r.hitPageCap };
    }),
  );
  return { ok: true, address, fetchedAt: new Date().toISOString(), holdings, unranked };
}
