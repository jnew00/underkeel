import { COIN_ID, type TokenReport, type WalletReport } from "../lib/api.ts";
import { withChecks } from "../lib/method/pools.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { recentChecks } from "./checks.ts";
import { coinLabel, coinOfMint, mintOf } from "./search.ts";
import { tokenReport, unlistedReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

export type PageReport = { ok: true; report: TokenReport & { ok: true }; cacheable: boolean } | { ok: false; status: number };

/**
 * What the token page reads for a coin ID or a Solana mint (GET /api/token/:id), with its Jupiter
 * checks applied. The MCP tool reads the same, so the two give the same numbers. Status 400 is a
 * malformed ID; others are CoinGecko's (0 for network).
 */
export async function pageReport(env: Env, input: string): Promise<PageReport> {
  let id = input;
  let mint: string | null = null;
  if (SOLANA_ADDRESS.test(id)) {
    // A mint: its coin when CoinGecko lists one, else its Solana pools alone.
    mint = id;
    let coinId = await coinOfMint(env, mint).catch(() => null);
    if (!coinId) {
      const r = await unlistedReport(env.CG_API_KEY, mint);
      if (r.ok) return { ok: true, report: r, cacheable: true };
      if (!("coinId" in r)) return r;
      coinId = r.coinId;
    }
    id = coinId;
  } else if (!COIN_ID.test(id)) return { ok: false, status: 400 };
  else {
    try {
      mint = await mintOf(env, id);
    } catch {
      // No mint means no pool addresses; the venue map still works.
    }
  }
  const report = await tokenReport(env.CG_API_KEY, id, mint);
  if (!report.ok) return report;
  const [checks, label] = await Promise.all([recentChecks(env, [id]).then((m) => m.get(id) ?? []), coinLabel(env, id).catch(() => null)]);
  return {
    ok: true,
    report: { ...report, map: withChecks(report.map, checks), checks, ...(label ? { symbol: label.symbol } : {}) },
    cacheable: report.poolsFailed === undefined,
  };
}

/** What the wallet page reads (GET /api/wallet/:address): its holdings, each venue map with its Jupiter checks. The MCP tool reads the same. */
export async function walletPageReport(env: Env, address: string): Promise<WalletReport> {
  if (!SOLANA_ADDRESS.test(address)) return { ok: false, status: 400 };
  const report = await walletReport(env.CG_API_KEY, address);
  if (!report.ok) return report;
  const checks = await recentChecks(env, report.holdings.map((h) => h.coinId));
  return { ...report, holdings: report.holdings.map((h) => (h.map ? { ...h, map: withChecks(h.map, checks.get(h.coinId) ?? []) } : h)) };
}
