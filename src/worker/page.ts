import { COIN_ID, type TokenReport, type WalletReport } from "../lib/api.ts";
import { withChecks } from "../lib/method/pools.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { recentChecks } from "./checks.ts";
import { coinOfMint, coinRow } from "./search.ts";
import { tokenReport, unlistedReport } from "./token.ts";
import { walletReport } from "./wallet.ts";

export type PageReport = { ok: true; report: TokenReport & { ok: true }; cacheable: boolean } | { ok: false; status: number };

// Kept until the token report it is built from is 60 s old (token.ts), so a repeated view reads nothing.
const TTL_MS = 60_000;
const MAX_ENTRIES = 200;
const memo = new Map<string, { at: number; page: PageReport & { ok: true } }>();
// Someone is waiting on the page: a CoinGecko 429 is retried once, not for 30 s.
const QUICK = { quick: true };

/**
 * What the token page reads for a coin ID or a Solana mint (GET /api/token/:id), with its Jupiter
 * checks applied. The MCP tool reads the same, so the two give the same numbers. Status 400 is a
 * malformed ID; others are CoinGecko's (0 for network).
 */
export async function pageReport(env: Env, input: string): Promise<PageReport> {
  const hit = memo.get(input);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.page;
  const page = await readPage(env, input);
  if (page.ok && page.cacheable) {
    memo.delete(input);
    // From when the token report was read, which may be up to a minute ago (token.ts keeps it): not a minute more.
    memo.set(input, { at: Date.parse(page.report.fetchedAt), page });
    if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  }
  return page;
}

async function readPage(env: Env, input: string): Promise<PageReport> {
  let id = input;
  if (SOLANA_ADDRESS.test(id)) {
    // A mint: its coin when CoinGecko lists one, else its Solana pools alone.
    let coinId = await coinOfMint(env, id).catch(() => null);
    if (!coinId) {
      const r = await unlistedReport(env.CG_API_KEY, id, QUICK);
      if (r.ok) return { ok: true, report: r, cacheable: true };
      if (!("coinId" in r)) return r;
      coinId = r.coinId;
    }
    id = coinId;
  } else if (!COIN_ID.test(id)) return { ok: false, status: 400 };
  // Its mint and symbol, one read. No mint means no pool addresses; the venue map still works.
  const row = await coinRow(env, id).catch(() => null);
  const mint = row?.mint ?? (id === input ? null : input);
  const [report, checks] = await Promise.all([
    tokenReport(env.CG_API_KEY, id, mint, QUICK),
    recentChecks(env, [id]).then((m) => m.get(id) ?? []),
  ]);
  if (!report.ok) return report;
  return {
    ok: true,
    report: { ...report, map: withChecks(report.map, checks), checks, ...(row ? { symbol: row.symbol } : {}) },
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
