import { decodeTx, fromBase64, type DecodedTx } from "./solanaTx.ts";

// Jupiter quotes for the pool cross-check (R7). Swap V1 /quote, because Swap V2 /order cannot
// restrict routing to one DEX or to direct routes; V1 is deprecated with no shutdown date
// (developers.jup.ag, checked 3 Dec 2026). Keyless use is limited to 0.5 requests a second.
export const JUPITER_QUOTE_URL = "https://api.jup.ag/swap/v1/quote";
export const KEYLESS_GAP_MS = 2100;
const KEYED_GAP_MS = 1100;

export interface JupiterQuote {
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  routePlan: { percent: number; swapInfo: { ammKey: string; label: string; inAmount: string; outAmount: string } }[];
}

/** Sells `amountRaw` of `inputMint` for `outputMint` on the given DEXs, direct routes only. Null when there is no route. */
export type Quoter = (inputMint: string, outputMint: string, amountRaw: bigint, dexes: string[]) => Promise<JupiterQuote | null>;

// Jupiter answers 400 with one of these codes when there is no route (checked 5 Dec 2026). Any other
// error, such as a malformed request (400, no code) or a retired path (404), is a failure, not a fact
// about the token.
const NO_ROUTE = new Set(["NO_ROUTES_FOUND", "COULD_NOT_FIND_ANY_ROUTE", "TOKEN_NOT_TRADABLE"]);
async function noRoute(res: Response): Promise<boolean> {
  if (res.status !== 400) return false;
  const body = (await res.json().catch(() => null)) as { errorCode?: unknown } | null;
  return typeof body?.errorCode === "string" && NO_ROUTE.has(body.errorCode);
}

export function jupiterQuoter(apiKey?: string): Quoter {
  const gap = apiKey ? KEYED_GAP_MS : KEYLESS_GAP_MS;
  let next = 0;
  return async (inputMint, outputMint, amountRaw, dexes) => {
    const wait = next - Date.now();
    next = Math.max(next, Date.now()) + gap;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const q = new URLSearchParams({
      inputMint,
      outputMint,
      amount: amountRaw.toString(),
      slippageBps: "50",
      onlyDirectRoutes: "true",
      dexes: dexes.join(","),
    });
    const res = await fetch(`${JUPITER_QUOTE_URL}?${q}`, { headers: apiKey ? { "x-api-key": apiKey } : {} });
    if (await noRoute(res)) return null; // no route for this pair and DEX
    if (!res.ok) throw new Error(`Jupiter ${res.status}`);
    return (await res.json()) as JupiterQuote;
  };
}

/** GeckoTerminal DEX IDs (pools endpoint) to Jupiter DEX labels (/swap/v1/program-id-to-label). */
export const JUPITER_LABELS: Record<string, string[]> = {
  orca: ["Whirlpool", "Orca V2"],
  raydium: ["Raydium", "Raydium CP"],
  "raydium-clmm": ["Raydium CLMM"],
  meteora: ["Meteora DLMM", "Meteora DLMM Pro"],
  "meteora-damm-v2": ["Meteora DAMM v2"],
  zerofi: ["ZeroFi"],
  hadron: ["Hadron"],
  manifest: ["Manifest"],
  pumpswap: ["Pump.fun Amm"],
};

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_UNIT = 1e6;
/** A 429. `resetAt`: when Jupiter says a slot frees up (ms since the epoch), from x-ratelimit-reset (seconds). */
export class JupiterRateLimit extends Error {
  readonly resetAt?: number;
  constructor(resetAt?: number) {
    super("Jupiter 429");
    this.resetAt = resetAt;
  }
}
const rateLimit = (res: Response) => {
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  return new JupiterRateLimit(reset > 0 ? reset * 1000 : undefined);
};

/**
 * What swapping `amountRaw` of `inputMint` returns in raw units of `outputMint` now, by Jupiter's
 * best route across every DEX. Null when there is no route. Called from the browser as well:
 * Jupiter's quote API is public and needs no key. Keyless callers must stay under 0.5 requests a
 * second (KEYLESS_GAP_MS).
 */
export async function quoteOut(inputMint: string, outputMint: string, amountRaw: string, signal?: AbortSignal): Promise<bigint | null> {
  const q = new URLSearchParams({ inputMint, outputMint, amount: amountRaw, slippageBps: "50" });
  const res = await fetch(`${JUPITER_QUOTE_URL}?${q}`, { signal });
  if (res.status === 429) throw rateLimit(res);
  if (await noRoute(res)) return null;
  if (!res.ok) throw new Error(`Jupiter ${res.status}`);
  return BigInt(((await res.json()) as JupiterQuote).outAmount);
}

/** What selling `amountRaw` of `inputMint` returns in USDC now (quoteOut). Null when there is no route. */
export async function sellQuote(inputMint: string, amountRaw: string, signal?: AbortSignal): Promise<number | null> {
  if (inputMint === USDC_MINT) return Number(amountRaw) / USDC_UNIT;
  const out = await quoteOut(inputMint, USDC_MINT, amountRaw, signal);
  return out === null ? null : Number(out) / USDC_UNIT;
}

// Selling from the wallet page (R15): Swap API V2, where Jupiter builds the transaction (/order)
// and lands it once the wallet has signed (/execute), so the browser needs no Solana RPC. Keyless;
// /order shares the 0.5 requests a second, /execute has its own allowance (developers.jup.ag,
// checked 8 Dec 2026).
export const JUPITER_ORDER_URL = "https://api.jup.ag/swap/v2/order";
export const JUPITER_EXECUTE_URL = "https://api.jup.ag/swap/v2/execute";

/** The /order fields the sale reads. Amounts are raw units, as strings. */
export interface JupiterOrder {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  /** The least the sale returns if it lands, after slippage. */
  otherAmountThreshold: string;
  slippageBps: number;
  swapMode?: string;
  feeBps?: number;
  router?: string;
  gasless?: boolean;
  taker?: string;
  signatureFeePayer?: string | null;
  prioritizationFeePayer?: string | null;
  rentFeePayer?: string | null;
  signatureFeeLamports?: number;
  prioritizationFeeLamports?: number;
  rentFeeLamports?: number;
  /** Base64; null with no taker, "" when Jupiter priced the sale but built no transaction. */
  transaction: string | null;
  lastValidBlockHeight?: string;
  requestId: string;
  errorCode?: number;
  errorMessage?: string;
}

/**
 * The order for selling `amountRaw` of `inputMint` to `outputMint` from `taker`'s wallet. RFQ
 * (JupiterZ) is left out: its market maker signs too, and the sale takes only orders the
 * holder alone signs and pays for.
 */
export function orderUrl(inputMint: string, outputMint: string, amountRaw: string, taker: string): string {
  const q = new URLSearchParams({ inputMint, outputMint, amount: amountRaw, taker, excludeRouters: "jupiterz" });
  return `${JUPITER_ORDER_URL}?${q}`;
}

/** Fetches an order. Throws JupiterRateLimit on a 429; any other refusal is returned as `{ error }`. */
export async function fetchOrder(url: string, signal?: AbortSignal): Promise<unknown> {
  // Called from the browser; the Workers types this file is also checked against have no `cache`.
  const init = { signal, cache: "no-store" };
  const res = await fetch(url, init as RequestInit);
  if (res.status === 429) throw rateLimit(res);
  const body = (await res.json().catch(() => null)) as unknown;
  if (res.ok) return body;
  const error = (body as { error?: unknown } | null)?.error;
  return { error: typeof error === "string" ? error : `Jupiter ${res.status}` };
}

export type OrderCheck =
  | { ok: true; order: JupiterOrder; tx: Uint8Array; decoded: DecodedTx }
  | { ok: false; reason: string };

// /order errorCode with an empty transaction, aggregator routers (developers.jup.ag, 8 Dec 2026).
const ORDER_ERRORS: Record<number, string> = {
  1: "The wallet holds less of this token than the sale asks for.",
  2: "The wallet has too little SOL for the network fee.",
  3: "The sale is too small for Jupiter to pay its fee.",
};

/**
 * Checks an /order answer against what was asked before its transaction reaches the wallet: the
 * same mints and amount, a minimum output above zero and no more than the expected one, and a
 * transaction the taker alone signs and pays for. It cannot check the swap's instructions; for
 * those, the sale trusts Jupiter, and the page says so.
 */
export function checkOrder(body: unknown, asked: { inputMint: string; outputMint: string; amountRaw: string; taker: string }): OrderCheck {
  const no = (reason: string): OrderCheck => ({ ok: false, reason });
  if (typeof body !== "object" || body === null) return no("Jupiter sent no order.");
  const o = body as Partial<JupiterOrder> & { error?: unknown };
  if (typeof o.error === "string" && !o.transaction) return no(`Jupiter: ${o.error}`);
  if (typeof o.errorCode === "number" || o.transaction === "") {
    return no(ORDER_ERRORS[o.errorCode ?? 0] ?? (typeof o.errorMessage === "string" ? `Jupiter: ${o.errorMessage}` : "Jupiter built no transaction for this sale."));
  }
  const strings = [o.inputMint, o.outputMint, o.inAmount, o.outAmount, o.otherAmountThreshold, o.transaction, o.requestId];
  if (strings.some((v) => typeof v !== "string" || v === "")) return no("Jupiter's order is missing a field.");
  const order = o as JupiterOrder;
  if (order.inputMint !== asked.inputMint || order.outputMint !== asked.outputMint) return no("Jupiter's order is for other tokens.");
  if (order.inAmount !== asked.amountRaw) return no("Jupiter's order is for another amount.");
  if (order.swapMode !== undefined && order.swapMode !== "ExactIn") return no("Jupiter's order is not a sale of a set amount.");
  let least: bigint, expected: bigint;
  try {
    least = BigInt(order.otherAmountThreshold);
    expected = BigInt(order.outAmount);
  } catch {
    return no("Jupiter's order has an amount that is not a number.");
  }
  if (least <= 0n || least > expected) return no("Jupiter's order has no sensible minimum.");
  // The review states the slippage: the minimum must be what it gives (Jupiter rounds down).
  const bps = order.slippageBps;
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000 || (least + 1n) * 10_000n < expected * BigInt(10_000 - bps)) {
    return no("Jupiter's order has a minimum that does not match its slippage.");
  }
  // Without it a pending sale could never be shown to have expired.
  if (typeof order.lastValidBlockHeight !== "string" || !/^[1-9]\d{0,11}$/.test(order.lastValidBlockHeight)) return no("Jupiter's order has no expiry height.");
  if (order.taker !== undefined && order.taker !== asked.taker) return no("Jupiter's order is for another wallet.");
  const payers = [order.signatureFeePayer, order.prioritizationFeePayer, order.rentFeePayer];
  if (order.gasless || payers.some((p) => p != null && p !== asked.taker)) {
    // With JupiterZ excluded and no payer set, Jupiter sponsors the fee only when the taker holds under 0.01 SOL
    // (developers.jup.ag/docs/swap/advanced/gasless).
    return no("Jupiter offered to pay the network fee because this wallet holds under 0.01 SOL, and this page signs only sales the wallet pays for. Add some SOL to sell here.");
  }
  let tx: Uint8Array, decoded: DecodedTx;
  try {
    tx = fromBase64(order.transaction!);
    decoded = decodeTx(tx);
  } catch {
    return no("Jupiter's transaction could not be read.");
  }
  if (decoded.requiredSignatures !== 1 || decoded.keys[0] !== asked.taker) {
    return no("Jupiter's transaction needs a signer other than this wallet, which this page does not sign.");
  }
  // A durable nonce (System AdvanceNonceAccount first) would let it land after its blockhash expires,
  // which the pending sale's expiry check assumes cannot happen.
  const f = decoded.first;
  if (f && f.program === SYSTEM_PROGRAM && f.data.length >= 4 && new DataView(f.data.buffer, f.data.byteOffset).getUint32(0, true) === 4) {
    return no("Jupiter's transaction uses a durable nonce, which this page does not sign.");
  }
  return { ok: true, order, tx, decoded };
}

/** Posts the signed transaction. Returns the HTTP status and body; throws only when no answer came. */
export async function executeOrder(signedTransaction: string, requestId: string, lastValidBlockHeight: string | undefined, signal?: AbortSignal) {
  const res = await fetch(JUPITER_EXECUTE_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ signedTransaction, requestId, ...(lastValidBlockHeight ? { lastValidBlockHeight } : {}) }),
    signal,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as unknown };
}

/**
 * sold: Jupiter confirmed this transaction (its signature is the one signed here), with what the
 * wallet received when Jupiter says. failed: Jupiter refused the transaction before sending it,
 * or it expired unsent; nothing was sold. pending: anything else (failed to land, an unknown error,
 * a 5xx, a contradictory or missing answer), to be settled from the chain.
 */
export type ExecuteOutcome =
  | { state: "sold"; outRaw: string | null }
  | { state: "failed"; reason: string }
  | { state: "pending"; reason: string };

// /execute codes that mean the transaction was refused before it was sent (developers.jup.ag
// /execute error codes, 8 Dec 2026): -1 order not found or expired, -2 invalid signed transaction,
// -3 invalid message bytes, -1003 not fully signed, -2002 invalid payload, -2003 quote expired.
// Believed only on a 200 or a 400. -1005 (expired before it landed) is a transaction Jupiter sent,
// whose end it judged by block height, and -1000 (failed to land), -1001 (unknown) and the rest may
// have landed: all pending, settled from the chain.
const NOTHING_SENT = new Set([-1, -2, -3, -1003, -2002, -2003]);
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const RAW = /^\d+$/;

export function executeOutcome(status: number, body: unknown, signature: string): ExecuteOutcome {
  const b = (typeof body === "object" && body !== null ? body : {}) as {
    status?: unknown;
    code?: unknown;
    signature?: unknown;
    error?: unknown;
    totalOutputAmount?: unknown;
  };
  const error = typeof b.error === "string" ? b.error : null;
  if (status === 200 && b.status === "Success" && (b.code === 0 || b.code === undefined)) {
    if (b.signature !== signature) return { state: "pending", reason: "Jupiter reported a success for another transaction." };
    return { state: "sold", outRaw: typeof b.totalOutputAmount === "string" && RAW.test(b.totalOutputAmount) ? b.totalOutputAmount : null };
  }
  if ((status === 200 || status === 400) && b.status !== "Success" && typeof b.code === "number" && NOTHING_SENT.has(b.code)) {
    return { state: "failed", reason: b.code === -1 ? "The order expired before it was sent." : `Jupiter refused the transaction${error ? `: ${error}` : "."}` };
  }
  return { state: "pending", reason: error ? `Jupiter: ${error}` : status === 200 ? "Jupiter has not confirmed the sale." : `Jupiter answered ${status || "nothing"}.` };
}
