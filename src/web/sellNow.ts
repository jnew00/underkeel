import { useEffect, useRef, useState } from "react";
import { JupiterRateLimit, KEYLESS_GAP_MS, quoteOut, sellQuote, USDC_MINT, USDC_UNIT } from "../lib/jupiter.ts";

/**
 * A holding quoted on Jupiter. ok: what the whole balance returns in USDC. part: no route for the
 * whole, but `fraction` of it (`amountRaw`) returns `usd`. none: no route even for the smallest
 * fraction tried.
 */
export type SellNow =
  | { state: "ok"; usd: number }
  | { state: "part"; fraction: number; amountRaw: string; usd: number }
  | { state: "none" }
  | { state: "failed" }
  /** Sold from this page (all of it, or the share named): the balance quoted is gone. */
  | { state: "sold"; label: string };

/** When the whole balance has no route, these shares of it are tried in turn: too large for the pools, or unsellable? */
const FRACTIONS = [10n, 100n];

const RATE_LIMIT_WAIT_MS = 10_000;
/** Past this, a reset time from Jupiter is not believed. */
const RATE_LIMIT_MAX_WAIT_MS = 60_000;

/**
 * Every Jupiter GET from the page (quotes and orders) waits its turn here, one every
 * KEYLESS_GAP_MS: Jupiter's keyless limit is per address, so the page's callers share it. An
 * urgent call (an order the visitor asked for) goes at the next free slot, ahead of background
 * quotes, which wait until it has settled. Aborting a call takes it out of the queue.
 */
let nextCall = 0;
let urgentRunning = 0;
const waiting: { urgent: boolean; go: () => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(pump, ms);
}
function pump() {
  timer = null;
  const i = waiting.findIndex((w) => w.urgent);
  // Background quotes hold while an order is out, so it gets the next slot and any retry it needs.
  if (waiting.length === 0 || (i < 0 && urgentRunning > 0)) return;
  const wait = nextCall - Date.now();
  if (wait > 0) return schedule(wait);
  const [w] = waiting.splice(i >= 0 ? i : 0, 1);
  nextCall = Date.now() + KEYLESS_GAP_MS;
  w.go();
  if (waiting.length) schedule(KEYLESS_GAP_MS);
}
function turn(signal: AbortSignal, urgent: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const w = {
      urgent,
      go: () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      },
    };
    const onAbort = () => {
      const i = waiting.indexOf(w);
      if (i >= 0) waiting.splice(i, 1);
      if (waiting.length === 0 && timer) {
        clearTimeout(timer);
        timer = null;
      }
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    waiting.push(w);
    if (!timer) pump();
  });
}

/** One Jupiter GET in its turn, with one retry after a 429, once Jupiter says a slot is free. */
export async function gated<T>(call: () => Promise<T>, signal: AbortSignal, urgent = false): Promise<T> {
  if (urgent) urgentRunning++;
  try {
    for (let tries = 0; ; tries++) {
      await turn(signal, urgent);
      signal.throwIfAborted();
      try {
        return await call();
      } catch (e) {
        if (!(e instanceof JupiterRateLimit)) throw e;
        const now = Date.now();
        nextCall = Math.max(nextCall, Math.min(e.resetAt ?? now + RATE_LIMIT_WAIT_MS, now + RATE_LIMIT_MAX_WAIT_MS));
        if (tries > 0) throw e;
      }
    }
  } finally {
    if (urgent) {
      urgentRunning--;
      if (!timer) pump();
    }
  }
}

// Kept so a change of view or sort does not quote again; a wallet opened again after this long is quoted afresh.
const SELL_NOW_TTL_MS = 5 * 60_000;
/** A failed quote is tried again this many times, this long after the pass that failed. */
const FAILED_RETRIES = 2;
const FAILED_RETRY_MS = 20_000;
const done = new Map<string, SellNow & { at: number }>();
const keyOf = (h: { mint: string; balanceRaw: string }) => `${h.mint}:${h.balanceRaw}`;
const doneListeners = new Set<() => void>();

/** Marks a holding's quote sold, so the row no longer shows what it would have returned or offers it again. */
export function forgetQuote(h: { mint: string; balanceRaw: string }, label: string) {
  done.set(keyOf(h), { state: "sold", label, at: Date.now() });
  doneListeners.forEach((l) => l());
}

/**
 * Quotes each holding in turn, in the order given, through the shared gate. Runs in the browser,
 * so each visitor uses their own allowance. A mint is missing from the result until its quote
 * settles; "sold" after forgetQuote.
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
    const l = () => tick((n) => n + 1);
    doneListeners.add(l);
    return () => void doneListeners.delete(l);
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    // One pass quotes what has no quote; a later pass quotes again what failed (a 429 that outlasted the gate's retry, a timeout).
    const pass = async () => {
      for (const h of holdings) {
        if (done.has(keyOf(h))) continue;
        const quote = (raw: string) => gated(() => sellQuote(h.mint, raw, ctrl.signal), ctrl.signal);
        let result: SellNow;
        try {
          const usd = await quote(h.balanceRaw);
          result = usd === null ? { state: "none" } : { state: "ok", usd };
          for (const d of result.state === "none" ? FRACTIONS : []) {
            const raw = BigInt(h.balanceRaw) / d;
            if (ctrl.signal.aborted || raw === 0n) break;
            const part = await quote(raw.toString());
            if (part === null) continue;
            result = { state: "part", fraction: 1 / Number(d), amountRaw: raw.toString(), usd: part };
            break;
          }
        } catch {
          result = { state: "failed" };
        }
        if (ctrl.signal.aborted) return;
        done.set(keyOf(h), { ...result, at: Date.now() });
        tick((n) => n + 1);
      }
    };
    void (async () => {
      await pass();
      for (let retry = 0; retry < FAILED_RETRIES; retry++) {
        const failed = holdings.filter((h) => done.get(keyOf(h))?.state === "failed");
        if (failed.length === 0 || ctrl.signal.aborted) return;
        await new Promise((r) => setTimeout(r, FAILED_RETRY_MS));
        if (ctrl.signal.aborted) return;
        for (const h of failed) if (done.get(keyOf(h))?.state === "failed") done.delete(keyOf(h));
        await pass();
      }
    })();
    return () => ctrl.abort();
    // `keys` stands for `holdings`: the same balances give the same quotes. A sold holding is
    // not quoted again until the holdings change: the sold row says what it returned.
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

/** One Jupiter quote in the page's turn (gated). */
const spaced = (inputMint: string, outputMint: string, amountRaw: string, signal: AbortSignal) =>
  gated(() => quoteOut(inputMint, outputMint, amountRaw, signal), signal);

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
