// Selling a holding from its wallet row (R15). Jupiter builds the transaction (/order), the page
// checks it (checkOrder: the mints, the amount, the holder the only signer and payer), the
// visitor's wallet signs it, and Jupiter lands it (/execute). The transaction sent is the message
// the wallet signed, once it is the reviewed one or that with only Phantom's additions (walletChange),
// with the signature checked against the holder's key; when Jupiter will not take a transaction
// the wallet changed, a Solana node sends it (POST /api/tx). One sale at a time across
// the site's tabs (a Web Lock); before anything is sent the signed transaction is kept in
// localStorage, and a sale whose outcome is unclear stays pending, with no new order offered for
// it, until the chain says it landed, failed or can no longer land (GET /api/tx/:signature).
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { WalletHolding } from "../lib/api.ts";
import { cleanLabel, pct } from "../lib/format.ts";
import { checkOrder, executeOrder, executeOutcome, fetchOrder, orderUrl, USDC_MINT, USDC_UNIT, type JupiterOrder } from "../lib/jupiter.ts";
import { lookupTables, rpc, sendSigned, type SendResult, type TxStatus } from "../lib/solanaRpc.ts";
import { base58, decodeTx, lookupTableAddresses, sameBytes, toBase64, verifySignature, walletChange, withSignature, type LookupTables } from "../lib/solanaTx.ts";
import { Hazard } from "./Hazard.tsx";
import { forgetQuote, gated, type SellNow } from "./sellNow.ts";
import { canSign, getConnected, getGeneration, onConnectedChange, signTransaction } from "./wallets.ts";

/** How long an order may sit under review before the wallet is asked to sign it; SIGNED_BY_MS less this is the wallet's time to approve. */
const REVIEW_MS = 20_000;
/**
 * How long after the order the wallet may take to sign; past it nothing is sent. An order's
 * blockhash lasts about 150 blocks (a live order had 121 left, about 48 s), so later is futile.
 */
const SIGNED_BY_MS = 40_000;
/**
 * A sale the chain has finalized stays on its row this long, across reloads: CoinGecko's balance
 * lags the chain, and the row would otherwise offer to sell the old balance again.
 */
const SOLD_SHOWN_MS = 30 * 60_000;
/** A sale's result this far under the holding's value is marked, as the Sells for figure is. */
const SALE_GAP = 0.25;
const EXECUTE_TIMEOUT_MS = 90_000;
/** A pending sale asks the chain again this often while its panel is open, backing off to POLL_MAX_MS on errors. */
const POLL_MS = 10_000;
const POLL_MAX_MS = 60_000;
const ORDER_TIMEOUT_MS = 20_000;
const STATUS_TIMEOUT_MS = 15_000;
/**
 * Selling runs on one origin: Web Locks and localStorage are per origin, so a second host (the
 * workers.dev address) would hold its own lock and records and could sell the same holding again.
 */
export const SELLS_HERE = typeof location !== "undefined" && ["underkeel.inceptyon.io", "localhost", "127.0.0.1"].includes(location.hostname);
export const SALE_HOST = "underkeel.inceptyon.io";
/**
 * "Not found and past its last valid height" settles a sale as never landed only this soon after
 * signing: the RPC's history is shorter than a week (a transaction an hour old was found, one six
 * days old was not, 9 Dec 2026), so later "not found" may mean "forgotten".
 */
const EXPIRY_TRUSTED_MS = 30 * 60_000;

/** What is sold, fixed when Sell is clicked: the raw amount that got the row's Sells for quote. */
export interface SaleSize {
  amountRaw: string;
  share: number;
  label: string;
}
export function saleSize(h: WalletHolding, q: SellNow | undefined): SaleSize | null {
  if (h.mint === USDC_MINT || h.valueUsd === null) return null;
  if (q?.state === "ok") return { amountRaw: h.balanceRaw, share: 1, label: "the whole holding" };
  if (q?.state === "part") return { amountRaw: q.amountRaw, share: q.fraction, label: `${pct(q.fraction, 0)} of it` };
  return null;
}
interface Snapshot extends SaleSize {
  address: string;
  mint: string;
  symbol: string;
  balanceRaw: string;
  /** The share's value at CoinGecko's price. */
  worthUsd: number | null;
}

interface Review {
  order: JupiterOrder;
  /** The transaction and message as checked: copies the wallet never sees. */
  tx: Uint8Array;
  message: Uint8Array;
  payerKey: Uint8Array;
  version: "legacy" | 0;
  fetchedAt: number;
  generation: number;
  walletName: string;
}
/** A signed sale kept until the chain settles it, then as a sold marker (soldAt) for SOLD_SHOWN_MS. */
interface Pending {
  address: string;
  mint: string;
  symbol: string;
  label: string;
  signature: string;
  signedTx: string;
  requestId: string;
  lastValidBlockHeight?: string;
  signedAt: number;
  /** The balance the sale was quoted from: its quote is marked sold once the chain finalizes the sale. */
  balanceRaw?: string;
  soldAt?: number;
  usd?: number | null;
}
type Step =
  | { step: "loading"; snap: Snapshot }
  | { step: "review"; snap: Snapshot; review: Review }
  | { step: "refused"; snap: Snapshot; reason: string }
  | { step: "signing"; snap: Snapshot; review: Review }
  | { step: "sending"; snap: Snapshot; pending: Pending }
  | { step: "failed"; snap: Snapshot | null; reason: string }
  | { step: "pending"; pending: Pending; reason: string; checking?: boolean; tooOld?: boolean }
  | { step: "sold"; symbol: string; label: string; signature: string; usd: number | null; at?: number; final?: boolean };
type Sale = Step & { attempt: number };

const sales = new Map<string, Sale>();
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();
let attempts = 0;
let busy = false;
let version = 0;
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Starts a new attempt for the row: every later write of an older attempt is dropped. */
const begin = (key: string, s: Step) => {
  const attempt = ++attempts;
  sales.set(key, { ...s, attempt });
  notify();
  return attempt;
};
/** Writes the attempt's next step, unless a newer attempt has taken the row. */
const step = (key: string, attempt: number, s: Step | null) => {
  if (sales.get(key)?.attempt !== attempt) return false;
  if (s) sales.set(key, { ...s, attempt });
  else sales.delete(key);
  notify();
  return true;
};
export const useSale = (key: string) => useSyncExternalStore(subscribe, () => sales.get(key));
export const useAnySale = (keys: string[]) => useSyncExternalStore(subscribe, () => keys.some((k) => sales.has(k)));
const useBusy = () => useSyncExternalStore(subscribe, () => busy);
const useVersion = () => useSyncExternalStore(subscribe, () => version);

// A change of wallet, account or capabilities closes every order still loading or under review.
onConnectedChange(() => {
  for (const [key, s] of sales) {
    if (s.step !== "loading" && s.step !== "review") continue;
    controllers.get(key)?.abort();
    step(key, s.attempt, { step: "failed", snap: s.snap, reason: "The wallet changed." });
  }
});

// Signed sales not yet settled, in localStorage: they outlive the tab and are seen by every tab.
const STORE = "underkeel:sale:";
export const saleKey = (address: string, mint: string) => `${address}:${mint}`;
function readPending(key: string): Pending | null {
  try {
    const v = localStorage.getItem(STORE + key);
    return v ? (JSON.parse(v) as Pending) : null;
  } catch {
    return null;
  }
}
/** Every write to the records runs under one lock, shared by the site's tabs. */
const withStore = <T,>(f: () => T): Promise<T> =>
  // Without Web Locks no sale is sent from this browser (sign refuses), so a plain call is safe for the rest.
  navigator.locks ? (navigator.locks.request("underkeel:sale-store", async () => f()) as Promise<T>) : Promise.resolve().then(f);
/** The holding's signed sale not yet settled, if any (a sold marker is settled). */
function unsettled(key: string): Pending | null {
  const k = readPending(key);
  return k && !k.soldAt ? k : null;
}
/** Writes the record unless an unsettled one is kept for the holding. Throws when it cannot: the sale is then not sent. */
const keepPending = (key: string, p: Pending) =>
  withStore(() => {
    if (unsettled(key)) throw new Error("a sale of this holding is already kept");
    localStorage.setItem(STORE + key, JSON.stringify(p));
  });
/** Turns this sale's record into a sold marker, once the chain has finalized it. */
const markSold = (key: string, signature: string, usd: number | null) =>
  withStore(() => {
    try {
      const k = readPending(key);
      if (k?.signature === signature) localStorage.setItem(STORE + key, JSON.stringify({ ...k, signedTx: "", soldAt: k.soldAt ?? Date.now(), usd: k.usd ?? usd }));
    } catch {
      // Unwritable storage: the row forgets the sale on reload.
    }
  });
/** The chain has finalized the sale: its record becomes a sold marker and the row's quote is marked sold. */
async function finalized(key: string, p: Pending, usd: number | null) {
  await markSold(key, p.signature, usd);
  if (p.balanceRaw) forgetQuote({ mint: p.mint, balanceRaw: p.balanceRaw }, p.label);
  finals++;
  notify();
}
/** Sales this tab has seen finalize: the wallet page reads its balances again after each. */
let finals = 0;
export const useFinals = () => useSyncExternalStore(subscribe, () => finals);
/** Sold markers this tab's visitor closed: not shown again here. */
const dismissed = new Set<string>();
/** Drops the record only if it is still this sale's: another tab may have kept a newer one. */
const dropPending = (key: string, signature: string) =>
  withStore(() => {
    try {
      if (readPending(key)?.signature === signature) localStorage.removeItem(STORE + key);
    } catch {
      // Unwritable storage: nothing to drop.
    }
  });

/**
 * Brings this tab in line with the kept records of this wallet, from this tab or another: a record
 * this tab does not show is shown and settled from the chain; a pending sale whose record has gone
 * or changed (another tab settled it, or kept a newer one) is asked about again.
 */
export function restoreSales(address: string) {
  const kept = new Map<string, Pending>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(`${STORE}${address}:`)) continue;
      const p = readPending(k.slice(STORE.length));
      if (p) kept.set(k.slice(STORE.length), p);
    }
  } catch {
    return; // Unreadable storage: nothing to restore.
  }
  for (const [key, p] of kept) {
    const s = sales.get(key);
    if (p.soldAt) {
      if (Date.now() - p.soldAt > SOLD_SHOWN_MS) void dropPending(key, p.signature);
      else if (!dismissed.has(p.signature) && (!s || (s.step === "pending" && s.pending.signature === p.signature))) {
        begin(key, { step: "sold", symbol: p.symbol, label: p.label, signature: p.signature, usd: p.usd ?? null, at: p.soldAt, final: true });
      }
      continue;
    }
    if (s && (s.step === "sending" || s.step === "signing")) continue;
    if (s?.step === "pending" && s.pending.signature === p.signature) continue;
    if (s?.step === "sold" && s.signature === p.signature) continue; // finalizing: finalizeSold marks the record
    const attempt = begin(key, { step: "pending", pending: p, reason: "This sale was signed in this browser and may have been sent." });
    void settle(key, attempt, p);
  }
  for (const [key, s] of sales) {
    if (key.startsWith(`${address}:`) && s.step === "pending" && kept.get(key)?.signature !== s.pending.signature) void settle(key, s.attempt, s.pending);
  }
}

/** The wallet page the rows sit in: the address they belong to. */
export const SaleScope = createContext<{ address: string }>({ address: "" });

async function order(key: string, snap: Snapshot) {
  const kept = unsettled(key);
  if (kept) {
    const attempt = begin(key, { step: "pending", pending: kept, reason: "A sale of this holding is not settled yet." });
    return void settle(key, attempt, kept);
  }
  controllers.get(key)?.abort();
  const ctrl = new AbortController();
  controllers.set(key, ctrl);
  const attempt = begin(key, { step: "loading", snap });
  const generation = getGeneration();
  const asked = { inputMint: snap.mint, outputMint: USDC_MINT, amountRaw: snap.amountRaw, taker: snap.address };
  let next: Step;
  try {
    const body = await gated(
      () => fetchOrder(orderUrl(asked.inputMint, asked.outputMint, asked.amountRaw, asked.taker), AbortSignal.any([ctrl.signal, AbortSignal.timeout(ORDER_TIMEOUT_MS)])),
      ctrl.signal,
      true,
    );
    const c = checkOrder(body, asked);
    const connected = getConnected();
    if (!c.ok) next = { step: "refused", snap, reason: c.reason };
    else if (getGeneration() !== generation || !canSign(connected, snap.address, c.decoded.version)) next = { step: "failed", snap, reason: "The wallet changed." };
    else
      next = {
        step: "review",
        snap,
        review: { order: c.order, tx: c.tx, message: c.decoded.message, payerKey: c.decoded.payerKey, version: c.decoded.version, fetchedAt: Date.now(), generation, walletName: connected!.wallet.name },
      };
  } catch {
    next = { step: "refused", snap, reason: "Jupiter did not answer." };
  }
  if (ctrl.signal.aborted) return;
  controllers.delete(key);
  step(key, attempt, next);
}

function close(key: string) {
  controllers.get(key)?.abort();
  controllers.delete(key);
  const s = sales.get(key);
  if (s?.step === "sold") dismissed.add(s.signature);
  if (s && s.step !== "pending" && s.step !== "sending" && s.step !== "signing") step(key, s.attempt, null);
}

/** One sale at a time: this tab (a flag set before any await) and every tab of the site (a Web Lock). */
async function sign(key: string) {
  const s = sales.get(key);
  if (busy || s?.step !== "review") return;
  busy = true;
  notify();
  const { attempt, snap, review } = s;
  try {
    if (!SELLS_HERE) return void step(key, attempt, { step: "failed", snap, reason: `Selling runs on ${SALE_HOST}. Nothing was sent.` });
    if (!navigator.locks) return void step(key, attempt, { step: "failed", snap, reason: "This browser cannot hold a sale to one tab. Nothing was sent." });
    await navigator.locks.request("underkeel:sale", { ifAvailable: true }, async (lock) => {
      if (!lock) return void step(key, attempt, { step: "failed", snap, reason: "Another tab is selling. Nothing was sent." });
      await signAndSend(key, attempt, snap, review);
    });
  } finally {
    busy = false;
    notify();
  }
}

/** A wallet's error for a request the visitor declined (EIP-1193's 4001, which Phantom uses, or its wording). */
const declined = (e: unknown) => {
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  return code === 4001 || /reject|declin|cancel|denied/i.test(String(message ?? ""));
};

// The page asks PublicNode itself first (it allows any origin), from the visitor's address: it
// rate-limits Cloudflare's shared addresses, so the Worker's routes are the second try.
const browserRpc = rpc();

/** The addresses in these lookup tables, from a Solana node; null when there was no usable answer. */
async function readTables(tables: string[]): Promise<LookupTables | null> {
  if (tables.length === 0) return {};
  try {
    return await lookupTables(browserRpc, tables);
  } catch {}
  try {
    const res = await fetch(`/api/alt?t=${tables.join(",")}`, { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; tables?: LookupTables } | null;
    return res.ok && body?.ok && body.tables && typeof body.tables === "object" ? body.tables : null;
  } catch {
    return null;
  }
}

/** Sends the signed transaction through a Solana node; null when there was no usable answer. */
async function relay(signedTx: string, signature: string): Promise<SendResult | null> {
  try {
    return await sendSigned(browserRpc, signedTx, signature);
  } catch {}
  try {
    const res = await fetch("/api/tx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tx: signedTx }),
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as SendResult | null;
    return res.ok && (body?.state === "sent" || (body?.state === "refused" && typeof body.error === "string")) ? body : null;
  } catch {
    return null;
  }
}

async function signAndSend(key: string, attempt: number, snap: Snapshot, review: Review) {
  const nothingSent = (reason: string) => void step(key, attempt, { step: "failed", snap, reason: `${reason} Nothing was sent.` });
  if (unsettled(key)) return nothingSent("A sale of this holding is not settled yet.");
  const connected = getConnected();
  if (Date.now() - review.fetchedAt > REVIEW_MS) return nothingSent("The order expired.");
  if (getGeneration() !== review.generation || !connected || !canSign(connected, snap.address, review.version)) return nothingSent("The wallet changed.");
  if (!step(key, attempt, { step: "signing", snap, review })) return;

  // The wallet gets its own copy, and has until SIGNED_BY_MS after the order to answer.
  let signed: Uint8Array;
  try {
    const left = SIGNED_BY_MS - (Date.now() - review.fetchedAt);
    signed = await Promise.race([
      signTransaction(connected, review.tx.slice()),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), left)),
    ]);
  } catch (e) {
    if ((e as Error).message === "timeout") return nothingSent("The wallet did not answer in time.");
    // Declined in the wallet: back to the review while the order is fresh. Any other error is said.
    if (!declined(e)) return nothingSent(`The wallet did not sign: ${cleanLabel(String((e as Error)?.message ?? e), 160) || "no reason given"}.`);
    return void step(key, attempt, Date.now() - review.fetchedAt < REVIEW_MS ? { step: "review", snap, review } : { step: "failed", snap, reason: "The order expired." });
  }
  if (sales.get(key)?.attempt !== attempt) return;
  if (getGeneration() !== review.generation || getConnected()?.account.address !== snap.address) return nothingSent("The wallet changed while signing.");
  if (Date.now() - review.fetchedAt > SIGNED_BY_MS) return nothingSent("The order expired while it was being signed.");

  // What is sent is the message the wallet signed, once it is the reviewed one (or that with only
  // Phantom's additions: Lighthouse checks, compute budget) and the signature is the holder's.
  let tx: Uint8Array, signature: string, changed: boolean;
  try {
    const d = decodeTx(signed);
    if (d.signatures.length !== 1) return nothingSent("The wallet changed the transaction's signers.");
    changed = !sameBytes(d.message, review.message);
    let change = changed ? walletChange(review.message, d.message) : null;
    // Compiled again, the message may name the same accounts through other lookup slots: compared by address.
    if (change) {
      const tables = await readTables(lookupTableAddresses(review.message, d.message));
      if (tables) change = walletChange(review.message, d.message, tables);
    }
    if (change) {
      console.warn("Underkeel: the wallet changed the transaction", { reviewed: toBase64(review.message), signed: toBase64(d.message) });
      return nothingSent(`The wallet ${change}.`);
    }
    if (!(await verifySignature(review.payerKey, d.signatures[0], d.message))) return nothingSent("The wallet's signature does not match this wallet.");
    tx = withSignature(d.signatures[0], d.message);
    signature = base58(d.signatures[0]);
  } catch {
    return nothingSent("The wallet's transaction could not be checked.");
  }
  // The wallet or the deadline may have changed while the signature was checked.
  if (sales.get(key)?.attempt !== attempt) return;
  if (getGeneration() !== review.generation || getConnected()?.account.address !== snap.address) return nothingSent("The wallet changed while signing.");
  if (Date.now() - review.fetchedAt > SIGNED_BY_MS) return nothingSent("The order expired while it was being signed.");
  const pending: Pending = {
    address: snap.address,
    mint: snap.mint,
    symbol: snap.symbol,
    label: snap.label,
    signature,
    signedTx: toBase64(tx),
    requestId: review.order.requestId,
    lastValidBlockHeight: review.order.lastValidBlockHeight,
    signedAt: Date.now(),
    balanceRaw: snap.balanceRaw,
  };
  // Kept before sending, so that if the page closes mid-send the next visit knows a sale may have landed.
  try {
    await keepPending(key, pending);
  } catch {
    return nothingSent("This browser would not keep a record of the sale, or another sale of this holding is kept.");
  }
  // Waiting for the storage lock gave the wallet and the deadline time to change.
  const stale =
    sales.get(key)?.attempt !== attempt
      ? "This sale was replaced."
      : getGeneration() !== review.generation || getConnected()?.account.address !== snap.address
        ? "The wallet changed while signing."
        : Date.now() - review.fetchedAt > SIGNED_BY_MS
          ? "The order expired while it was being signed."
          : null;
  if (stale) {
    await dropPending(key, signature);
    return nothingSent(stale);
  }
  if (!step(key, attempt, { step: "sending", snap, pending })) return;
  let outcome: ReturnType<typeof executeOutcome>;
  try {
    const res = await executeOrder(pending.signedTx, pending.requestId, pending.lastValidBlockHeight, AbortSignal.timeout(EXECUTE_TIMEOUT_MS));
    outcome = executeOutcome(res.status, res.body, signature);
  } catch {
    outcome = { state: "pending", reason: "No answer from Jupiter." };
  }
  // Jupiter's /order transactions are not to be modified (developers.jup.ag/docs/swap), so it may
  // refuse what the wallet changed: then a Solana node sends it. The same signature lands once at most.
  if (changed && outcome.state !== "sold") {
    const sent = await relay(pending.signedTx, signature);
    if (sent?.state === "sent") outcome = { state: "pending", reason: "Jupiter did not take the transaction as the wallet changed it, so a Solana node sent it." };
    else if (sent?.state === "refused" && outcome.state === "failed") outcome = { state: "failed", reason: `${outcome.reason} A Solana node refused it too: ${cleanLabel(sent.error, 160)}.` };
    else if (!sent) outcome = { state: "pending", reason: "Jupiter did not take the transaction as the wallet changed it; a Solana node may have sent it." };
  }
  if (outcome.state === "sold") {
    const usd = outcome.outRaw === null ? null : Number(outcome.outRaw) / USDC_UNIT;
    step(key, attempt, { step: "sold", symbol: snap.symbol, label: snap.label, signature, usd });
    void finalizeSold(key, attempt, pending, usd);
    return;
  }
  if (outcome.state === "failed") {
    await dropPending(key, signature);
    step(key, attempt, { step: "failed", snap, reason: `${outcome.reason} Nothing was sold.` });
    return;
  }
  if (step(key, attempt, { step: "pending", pending, reason: outcome.reason })) void settle(key, attempt, pending);
}

/** When each pending sale may next be asked about by the poll, backing off after an error or a 429. */
const nextCheck = new Map<string, { at: number; wait: number }>();
/** Signatures not to ask about again before this time: the route's Retry-After. Applies to every check. */
const cooldown = new Map<string, number>();

/** One read of a signature's status from the Worker; null when there was no usable answer. */
async function readStatus(p: Pending): Promise<TxStatus | null> {
  try {
    const q = p.lastValidBlockHeight ? `?lvbh=${encodeURIComponent(p.lastValidBlockHeight)}` : "";
    const res = await fetch(`/api/tx/${p.signature}${q}`, { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    if (res.status === 429) cooldown.set(p.signature, Date.now() + (Number(res.headers.get("retry-after")) * 1000 || POLL_MAX_MS));
    return res.ok ? ((await res.json()) as TxStatus) : null;
  } catch {
    return null;
  }
}
const cooling = (p: Pending) => Date.now() < (cooldown.get(p.signature) ?? 0);
/** Failed on chain, or expired while the lookup's history still reaches the signing. */
const settledUnsold = (status: TxStatus | null, p: Pending) =>
  status?.state === "failed" || (status?.state === "expired" && Date.now() - p.signedAt <= EXPIRY_TRUSTED_MS);

/** Asks the chain about a pending sale; only a landed, failed or expired answer settles it. */
async function settle(key: string, attempt: number, p: Pending) {
  const s = sales.get(key);
  if (s?.attempt !== attempt || s.step !== "pending" || s.checking || cooling(p)) return;
  step(key, attempt, { ...s, checking: true });
  const status = await readStatus(p);
  const wait = Date.now() - p.signedAt > EXPIRY_TRUSTED_MS ? POLL_MAX_MS : status ? POLL_MS : Math.min(POLL_MAX_MS, (nextCheck.get(key)?.wait ?? POLL_MS) * 2);
  nextCheck.set(key, { at: Date.now() + wait, wait });
  const now = sales.get(key);
  if (now?.attempt !== attempt || now.step !== "pending") return;
  if (status?.state === "landed") {
    await finalized(key, p, null);
    step(key, attempt, { step: "sold", symbol: p.symbol, label: p.label, signature: p.signature, usd: null, at: Date.now(), final: true });
    return;
  }
  if (settledUnsold(status, p)) {
    const reason = status?.state === "failed" ? "The transaction failed on chain; nothing was sold." : "The transaction expired without landing; nothing was sold.";
    await dropPending(key, p.signature);
    step(key, attempt, { step: "failed", snap: null, reason });
    return;
  }
  // Past the window in which "expired" is believed, the visitor may clear it, whatever the lookup says.
  // A record another tab dropped changes nothing here: this tab asks by the signature it holds.
  step(key, attempt, { ...now, checking: false, tooOld: Date.now() - p.signedAt > EXPIRY_TRUSTED_MS });
}

/**
 * After Jupiter's Success (confirmed), the record stays until the chain has finalized the
 * transaction; a later visit restores it as pending if this page closes first.
 */
async function finalizeSold(key: string, attempt: number, p: Pending, usd: number | null) {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    if (cooling(p)) continue;
    const status = await readStatus(p);
    if (status?.state === "landed") {
      await finalized(key, p, usd);
      const s = sales.get(key);
      if (s?.attempt === attempt && s.step === "sold") step(key, attempt, { ...s, at: Date.now(), final: true });
      return;
    }
    if (settledUnsold(status, p)) {
      await dropPending(key, p.signature);
      const reason = "Jupiter reported the sale, but the transaction did not finalize on chain; nothing was sold.";
      step(key, attempt, { step: "failed", snap: null, reason });
      return;
    }
  }
  // Not final after two minutes: the pending poll takes it from here, so the row can still settle either way.
  const s = sales.get(key);
  if (s?.attempt === attempt && s.step === "sold") {
    step(key, attempt, { step: "pending", pending: p, reason: "Jupiter reported the sale; the chain has not finalized it yet." });
  }
}

/**
 * The visitor clears a sale the chain lookup can no longer settle, having checked the wallet's own
 * history. Only this sale's record is dropped.
 */
async function clearUnsettled(key: string, attempt: number, p: Pending) {
  if (sales.get(key)?.attempt !== attempt) return;
  await dropPending(key, p.signature);
  step(key, attempt, null);
}

const cents = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Rounded down, so "at least" never shows more than the minimum. */
const centsDown = (raw: string) => cents(Number(BigInt(raw) / BigInt(USDC_UNIT / 100)) / 100);
const TxLink = ({ sig }: { sig: string }) => (
  <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noopener noreferrer">
    {sig.slice(0, 6)}…{sig.slice(-6)} on Solscan
  </a>
);

/** Re-renders every second while `on`, for the review's countdown. */
function useClock(on: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
  return Date.now();
}

/** The Sell button in a row's Sells for cell: there only when the connected wallet is this page's and can sign. */
export function SellButton({ h, size, connected }: { h: WalletHolding; size: SaleSize; connected: boolean }) {
  const { address } = useContext(SaleScope);
  const sale = useSale(saleKey(address, h.mint));
  if (!connected || !SELLS_HERE || sale) return null;
  const snap: Snapshot = { ...size, address, mint: h.mint, symbol: h.symbol, balanceRaw: h.balanceRaw, worthUsd: h.valueUsd === null ? null : h.valueUsd * size.share };
  return (
    <button type="button" className="btn sell" onClick={() => void order(saleKey(address, h.mint), snap)}>
      Sell
    </button>
  );
}

/** Pending sales of this wallet for holdings the page does not list (sold, or past the ones read). */
export function UnlistedSales({ address, listed }: { address: string; listed: Set<string> }) {
  useVersion();
  const keys = [...sales.keys()].filter((k) => k.startsWith(`${address}:`) && !listed.has(k.slice(address.length + 1)));
  if (keys.length === 0) return null;
  return (
    <>
      {keys.map((k) => (
        <SalePanel key={k} mint={k.slice(address.length + 1)} />
      ))}
    </>
  );
}

/** The sale under a row: the order to review, then signing, sending and the outcome. */
export function SalePanel({ mint }: { mint: string }) {
  const { address } = useContext(SaleScope);
  const key = saleKey(address, mint);
  const sale = useSale(key);
  const lock = useBusy();
  const now = useClock(sale?.step === "review");
  const polling = sale?.step === "pending" ? sale.attempt : null;
  useEffect(() => {
    if (polling === null) return;
    const t = setInterval(() => {
      const s = sales.get(key);
      if (s?.step === "pending" && Date.now() >= (nextCheck.get(key)?.at ?? 0)) void settle(key, s.attempt, s.pending);
    }, POLL_MS / 2);
    return () => clearInterval(t);
  }, [key, polling]);
  if (!sale) return null;
  const snap = "snap" in sale ? sale.snap : null;
  const sym = (snap?.symbol ?? ("pending" in sale ? sale.pending.symbol : "symbol" in sale ? sale.symbol : "")).toUpperCase();
  const again = snap && (
    <button type="button" className="btn" onClick={() => void order(key, snap)}>
      Get a new quote
    </button>
  );
  const dismiss = (
    <button type="button" className="btn" onClick={() => close(key)}>
      Close
    </button>
  );
  const jup = (
    <a className="jup" href={`https://jup.ag/swap?sell=${mint}&buy=${USDC_MINT}`} target="_blank" rel="noopener noreferrer">
      Sell on Jupiter instead
    </a>
  );
  let body;
  switch (sale.step) {
    case "loading":
      body = (
        <div className="sell-actions">
          <span aria-live="polite">Asking Jupiter for an order to sell {sale.snap.label}…</span> {dismiss}
        </div>
      );
      break;
    case "refused":
      body = (
        <>
          <p>
            <Hazard /> {sale.reason}
          </p>
          <div className="sell-actions">
            {dismiss} {jup}
          </div>
        </>
      );
      break;
    case "review":
    case "signing": {
      const o = sale.review.order;
      const out = Number(o.outAmount) / USDC_UNIT;
      const worth = sale.snap.worthUsd;
      const diff = worth ? out / worth - 1 : null;
      const sol = ((o.signatureFeeLamports ?? 0) + (o.prioritizationFeeLamports ?? 0) + (o.rentFeeLamports ?? 0)) / 1e9;
      // priceImpact is a percent; priceImpactPct, a fraction, is deprecated.
      const impact = Number((o as { priceImpact?: unknown }).priceImpact) / 100;
      const left = Math.max(0, Math.ceil((REVIEW_MS - (now - sale.review.fetchedAt)) / 1000));
      const signing = sale.step === "signing";
      body = (
        <>
          <p>
            Jupiter&apos;s order to sell {sale.snap.label} of {sym} for USDC: you receive about <b>{cents(out)}</b>, and at least{" "}
            <b>{centsDown(o.otherAmountThreshold)}</b> if it lands ({pct(o.slippageBps / 10_000, 1)} slippage).
          </p>
          <p className="more">
            {diff !== null && (
              <span className={diff < -SALE_GAP ? "over" : undefined}>
                {diff < -SALE_GAP && <Hazard label={`More than ${SALE_GAP * 100}% under its value`} />} {diff < 0 ? "−" : "+"}
                {pct(Math.abs(diff), Math.abs(diff) < 0.1 ? 1 : 0)} against its value at CoinGecko&apos;s price.{" "}
              </span>
            )}
            {Number.isFinite(impact) && <>Price impact {pct(Math.abs(impact), 2)}. </>}
            Jupiter&apos;s fee {pct((o.feeBps ?? 0) / 10_000, 1)}; network fees and account rent {sol.toFixed(sol < 0.001 ? 6 : 4)} SOL.
          </p>
          <div className="sell-actions">
            {signing ? (
              <span aria-live="polite">Waiting for {sale.review.walletName}…</span>
            ) : left > 0 ? (
              <>
                <button type="button" className="btn primary" disabled={lock} onClick={() => void sign(key)}>
                  Sign in {sale.review.walletName}
                </button>
                {dismiss}
                <span className="note">Order good for {left} s</span>
              </>
            ) : (
              <>
                <span className="note">The order has expired.</span> {again} {dismiss}
              </>
            )}
          </div>
          <p className="note">
            Built and sent by Jupiter, signed in your wallet; the figures are Jupiter&apos;s. Underkeel never holds funds or keys, and adds
            no fee.
          </p>
        </>
      );
      break;
    }
    case "sending":
      body = (
        <p aria-live="polite">
          Sending through Jupiter… <TxLink sig={sale.pending.signature} />
        </p>
      );
      break;
    case "sold":
      body = (
        <>
          <p aria-live="polite">
            Sold {sale.label} of {sym}
            {sale.at && <> at {new Date(sale.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</>}
            {sale.usd !== null ? (
              <>
                {" "}
                for <b>{cents(sale.usd)}</b> USDC
              </>
            ) : (
              "; Solscan shows what it returned"
            )}
            . <TxLink sig={sale.signature} />
          </p>
          <p className="more">The balances on this page are CoinGecko&apos;s and may not show this sale yet.</p>
          {sale.final ? (
            <div className="sell-actions">{dismiss}</div>
          ) : (
            <p className="more">Jupiter confirmed it; Underkeel is waiting for the chain to finalize it.</p>
          )}
        </>
      );
      break;
    case "failed":
      body = (
        <>
          <p aria-live="polite">{sale.reason}</p>
          <div className="sell-actions">
            {again} {dismiss}
          </div>
        </>
      );
      break;
    case "pending":
      body = (
        <>
          <p aria-live="polite">
            <Hazard /> A sale of {sale.pending.label} of {sym} is waiting for confirmation. {sale.reason.replace(/\.?$/, ".")} The transaction:{" "}
            <TxLink sig={sale.pending.signature} />.
          </p>
          <p className="more">
            Underkeel asks the chain every few seconds and offers no new order for this holding until the transaction has landed, failed, or
            can no longer land. The signed transaction is kept in this browser until then.
          </p>
          {sale.tooOld && (
            <p className="more">
              It was signed too long ago for the chain lookup to tell whether it never landed. Check your wallet&apos;s own history for
              this sale. Clearing it lets you sell this holding again; it does not undo the earlier sale if that did land.
            </p>
          )}
          <div className="sell-actions">
            <button type="button" className="btn" disabled={sale.checking} onClick={() => void settle(key, sale.attempt, sale.pending)}>
              {sale.checking ? "Checking…" : "Check now"}
            </button>
            {sale.tooOld && (
              <button type="button" className="btn" onClick={() => void clearUnsettled(key, sale.attempt, sale.pending)}>
                I have checked my wallet: clear this
              </button>
            )}
          </div>
        </>
      );
      break;
  }
  return <div className="sell-panel">{body}</div>;
}
