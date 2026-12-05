import { useEffect, useState } from "react";
import { JupiterRateLimit, KEYLESS_GAP_MS, sellQuote } from "../lib/jupiter.ts";

/** A holding's whole balance quoted on Jupiter: what it returns in USDC, no route, or a failed call. */
export type SellNow = { state: "ok"; usd: number } | { state: "none" } | { state: "failed" };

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
        let result: SellNow;
        try {
          let usd: number | null;
          try {
            usd = await sellQuote(h.mint, h.balanceRaw, ctrl.signal);
          } catch (e) {
            if (!(e instanceof JupiterRateLimit)) throw e;
            await sleep(RATE_LIMIT_WAIT_MS);
            if (ctrl.signal.aborted) return;
            usd = await sellQuote(h.mint, h.balanceRaw, ctrl.signal);
          }
          result = usd === null ? { state: "none" } : { state: "ok", usd };
        } catch {
          if (ctrl.signal.aborted) return;
          result = { state: "failed" };
        }
        done.set(keyOf(h), result);
        tick((n) => n + 1);
        await sleep(KEYLESS_GAP_MS);
        if (ctrl.signal.aborted) return;
      }
    })();
    return () => ctrl.abort();
    // `keys` stands for `holdings`: the same balances give the same quotes.
  }, [keys]);
  return new Map(holdings.flatMap((h) => (done.has(keyOf(h)) ? [[h.mint, done.get(keyOf(h))!] as const] : [])));
}
