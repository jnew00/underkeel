import { useEffect, useState } from "react";
import { JupiterRateLimit, KEYLESS_GAP_MS, sellQuote } from "../lib/jupiter.ts";

/**
 * A holding quoted on Jupiter. ok: what the whole balance returns in USDC. part: no route for the
 * whole, but `fraction` of it returns `usd`. none: no route even for the smallest fraction tried.
 */
export type SellNow =
  | { state: "ok"; usd: number }
  | { state: "part"; fraction: number; usd: number }
  | { state: "none" }
  | { state: "failed" };

/** When the whole balance has no route, these shares of it are tried in turn: too large for the pools, or unsellable? */
const FRACTIONS = [10n, 100n];

const RATE_LIMIT_WAIT_MS = 10_000;
// Kept for the page's life, so a change of view or sort does not quote again.
const done = new Map<string, SellNow>();
const keyOf = (h: { mint: string; balanceRaw: string }) => `${h.mint}:${h.balanceRaw}`;

/**
 * Quotes each holding in turn, in the order given, one call every KEYLESS_GAP_MS (Jupiter's keyless
 * limit). Runs in the browser, so each visitor uses their own allowance. A mint is missing from
 * the result until its quote settles.
 */
export function useSellNow(holdings: { mint: string; balanceRaw: string }[]): Map<string, SellNow> {
  const [, tick] = useState(0);
  const keys = holdings.map(keyOf).join(",");
  useEffect(() => {
    const ctrl = new AbortController();
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      for (const h of holdings) {
        if (done.has(keyOf(h))) continue;
        const quote = async (raw: string) => {
          try {
            return await sellQuote(h.mint, raw, ctrl.signal);
          } catch (e) {
            if (!(e instanceof JupiterRateLimit)) throw e;
            await sleep(RATE_LIMIT_WAIT_MS);
            return sellQuote(h.mint, raw, ctrl.signal);
          } finally {
            await sleep(KEYLESS_GAP_MS);
          }
        };
        let result: SellNow;
        try {
          const usd = await quote(h.balanceRaw);
          result = usd === null ? { state: "none" } : { state: "ok", usd };
          for (const d of result.state === "none" ? FRACTIONS : []) {
            const raw = BigInt(h.balanceRaw) / d;
            if (ctrl.signal.aborted || raw === 0n) break;
            const part = await quote(raw.toString());
            if (part === null) continue;
            result = { state: "part", fraction: 1 / Number(d), usd: part };
            break;
          }
        } catch {
          result = { state: "failed" };
        }
        if (ctrl.signal.aborted) return;
        done.set(keyOf(h), result);
        tick((n) => n + 1);
      }
    })();
    return () => ctrl.abort();
    // `keys` stands for `holdings`: the same balances give the same quotes.
  }, [keys]);
  return new Map(holdings.flatMap((h) => (done.has(keyOf(h)) ? [[h.mint, done.get(keyOf(h))!] as const] : [])));
}
