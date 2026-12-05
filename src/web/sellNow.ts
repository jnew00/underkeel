import { useEffect, useRef, useState } from "react";
import { JupiterRateLimit, KEYLESS_GAP_MS, quoteOut, sellQuote, USDC_MINT, USDC_UNIT } from "../lib/jupiter.ts";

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
// Kept so a change of view or sort does not quote again; a wallet opened again after this long is quoted afresh.
const SELL_NOW_TTL_MS = 5 * 60_000;
const done = new Map<string, SellNow & { at: number }>();
const keyOf = (h: { mint: string; balanceRaw: string }) => `${h.mint}:${h.balanceRaw}`;

/**
 * Quotes each holding in turn, in the order given, one call every KEYLESS_GAP_MS (Jupiter's keyless
 * limit). Runs in the browser, so each visitor uses their own allowance. A mint is missing from
 * the result until its quote settles.
 */
export function useSellNow(holdings: { mint: string; balanceRaw: string }[]): Map<string, SellNow> {
  const [, tick] = useState(0);
  const keys = holdings.map(keyOf).join(",");
  // Each time the balances change (fresh values arrive), before this render reads the quotes: an
  // old quote would be set against a fresh value, so it is dropped and quoted again.
  const purgedFor = useRef<string | null>(null);
  if (purgedFor.current !== keys) {
    purgedFor.current = keys;
    for (const [k, q] of done) if (Date.now() - q.at > SELL_NOW_TTL_MS) done.delete(k);
  }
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
        done.set(keyOf(h), { ...result, at: Date.now() });
        tick((n) => n + 1);
      }
    })();
    return () => ctrl.abort();
    // `keys` stands for `holdings`: the same balances give the same quotes.
  }, [keys]);
  return new Map(holdings.flatMap((h) => (done.has(keyOf(h)) ? [[h.mint, done.get(keyOf(h))!] as const] : [])));
}

/** The exit plan's sale quoted on Jupiter. unsellable: no route even for the reference sale. none: no route at this size. */
export type SaleQuote = { state: "quoting" } | { state: "ok"; usd: number } | { state: "none" } | { state: "unsellable" } | { state: "failed" };

/** The small sale whose rate is the price a larger sale is set against, as in the pool check (R7). */
export const REFERENCE_SALE_USD = 20;
const REFERENCE_TTL_MS = 5 * 60_000;
/** Per mint: the raw token units that sell for one USDC at the reference sale's rate; null with no route. */
const references = new Map<string, { at: number; perUsd: number | null }>();
let nextCall = 0;

/** One Jupiter quote, after the keyless gap since the last one from this page. One retry after a 429. */
async function spaced(inputMint: string, outputMint: string, amountRaw: string, signal: AbortSignal): Promise<bigint | null> {
  for (let tries = 0; ; tries++) {
    while (Date.now() < nextCall) await new Promise((r) => setTimeout(r, nextCall - Date.now()));
    signal.throwIfAborted();
    nextCall = Date.now() + KEYLESS_GAP_MS;
    try {
      return await quoteOut(inputMint, outputMint, amountRaw, signal);
    } catch (e) {
      if (!(e instanceof JupiterRateLimit) || tries > 0) throw e;
      nextCall = Date.now() + RATE_LIMIT_WAIT_MS;
    }
  }
}

/**
 * Buys $20 of the token, then quotes selling what that bought: the units per dollar at a small
 * sale's rate, with no CoinGecko price or decimals needed. Two calls, kept five minutes.
 */
async function reference(mint: string, signal: AbortSignal): Promise<number | null> {
  const hit = references.get(mint);
  if (hit && Date.now() - hit.at < REFERENCE_TTL_MS) return hit.perUsd;
  const bought = await spaced(USDC_MINT, mint, String(REFERENCE_SALE_USD * USDC_UNIT), signal);
  const back = bought === null || bought === 0n ? null : await spaced(mint, USDC_MINT, bought.toString(), signal);
  const perUsd = !bought || !back ? null : Number(bought) / (Number(back) / USDC_UNIT);
  references.set(mint, { at: Date.now(), perUsd });
  return perUsd;
}

/**
 * What selling `sizeUsd` of the token returns in USDC on Jupiter now, where `sizeUsd` is valued at
 * the rate a $20 sale gets. Asked from the browser; null when there is no mint to quote.
 */
export function useSaleQuote(mint: string | null, sizeUsd: number): SaleQuote | null {
  const [got, setGot] = useState<{ key: string; quote: SaleQuote } | null>(null);
  const quotable = mint !== null && mint !== USDC_MINT;
  const key = `${mint}:${sizeUsd}`;
  useEffect(() => {
    if (!quotable) return;
    const ctrl = new AbortController();
    void (async () => {
      let quote: SaleQuote;
      try {
        const perUsd = await reference(mint, ctrl.signal);
        if (perUsd === null) quote = { state: "unsellable" };
        else {
          const out = await spaced(mint, USDC_MINT, BigInt(Math.max(1, Math.round(perUsd * sizeUsd))).toString(), ctrl.signal);
          quote = out === null ? { state: "none" } : { state: "ok", usd: Number(out) / USDC_UNIT };
        }
      } catch {
        quote = { state: "failed" };
      }
      if (!ctrl.signal.aborted) setGot({ key, quote });
    })();
    return () => ctrl.abort();
  }, [key]);
  if (!quotable) return null;
  return got?.key === key ? got.quote : { state: "quoting" };
}
