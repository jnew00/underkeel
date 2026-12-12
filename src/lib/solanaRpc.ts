import { base58, fromBase58, fromBase64 } from "./solanaTx.ts";

// Whether a sale's transaction landed (R15), from a free, keyless Solana RPC, asked by the Worker:
// GET /api/tx/:signature. No CoinGecko call. PublicNode, because Solana's own public endpoint
// (api.mainnet-beta.solana.com) refuses browser origins and Cloudflare Workers ("Your IP or
// provider is blocked", checked 9 Dec 2026).
export const SOLANA_RPC = "https://solana-rpc.publicnode.com";

/**
 * landed: finalized without error. failed: finalized with an error, so the swap did not happen
 * (the network fee was paid). expired: not on chain, read at or after a finalized slot whose
 * block height is past the transaction's last valid height, so it never will be. unknown: none of
 * these yet, or an answer that could not be trusted.
 */
export type TxStatus = { state: "landed" } | { state: "failed"; error: string } | { state: "expired" } | { state: "unknown" };

/** A transaction signature: base58 of exactly 64 bytes. */
export const isSignature = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s) && fromBase58(s)?.length === 64;

const RPC_TIMEOUT_MS = 10_000;
type Rpc = (method: string, params: unknown[]) => Promise<unknown>;
// The default calls the global fetch: Workers refuse a fetch called apart from its global ("Illegal invocation").
export const rpc =
  (url = SOLANA_RPC, fetcher: typeof fetch = (input, init) => fetch(input, init)): Rpc =>
  async (method, params) => {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as { result?: unknown; error?: { code?: number; message?: string; data?: unknown } } | null;
    if (!res.ok || !body || body.error || !("result" in body)) {
      throw Object.assign(new Error(`Solana RPC ${method}: ${body?.error?.message ?? res.status}`), { code: body?.error?.code, data: body?.error?.data });
    }
    return body.result;
  };

const MIN_CONTEXT_SLOT_NOT_REACHED = -32016;
/**
 * From Agave 4.5 a finalized lookup with minContextSlot waits until the node's transaction history
 * is complete to that slot; before, only its bank was. A null is believed only from such a node.
 */
const historyGated = (v: unknown) => {
  const m = typeof v === "string" ? /^(\d+)\.(\d+)\./.exec(v) : null;
  return !!m && (Number(m[1]) > 4 || (Number(m[1]) === 4 && Number(m[2]) >= 5));
};
const slotLike = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/**
 * The finalized slot and block height come from one call (getEpochInfo), before the status. The
 * status is a finalized lookup with that slot as its minimum context (the node refuses until its
 * transaction history is complete to there), so a lagging backend cannot pass for "not on chain".
 * Anything but a status object with `err`, or a literal null, throws.
 */
export async function txStatus(call: Rpc, signature: string, lastValidBlockHeight: number | null): Promise<TxStatus> {
  const epoch = (await call("getEpochInfo", [{ commitment: "finalized" }])) as { absoluteSlot?: unknown; blockHeight?: unknown } | null;
  if (!slotLike(epoch?.absoluteSlot) || !slotLike(epoch?.blockHeight)) throw new Error("bad epoch info");
  const ask = () =>
    call("getSignatureStatuses", [[signature], { searchTransactionHistory: true, commitment: "finalized", minContextSlot: epoch.absoluteSlot }]);
  // The RPC balances over nodes: one whose history has not reached that slot yet refuses (-32016). Once more, a second later.
  const statuses = (await ask().catch(async (e: { code?: number }) => {
    if (e?.code !== MIN_CONTEXT_SLOT_NOT_REACHED) throw e;
    await new Promise((r) => setTimeout(r, 1000));
    return ask();
  })) as { context?: { slot?: unknown; apiVersion?: unknown }; value?: unknown } | null;
  if (!Array.isArray(statuses?.value) || statuses.value.length !== 1 || !slotLike(statuses.context?.slot)) throw new Error("bad statuses");
  const s = statuses.value[0] as unknown;
  if (s === null) {
    const past = lastValidBlockHeight !== null && epoch.blockHeight > lastValidBlockHeight && statuses.context.slot >= epoch.absoluteSlot;
    return past && historyGated(statuses.context.apiVersion) ? { state: "expired" } : { state: "unknown" };
  }
  if (typeof s !== "object" || !("err" in s)) throw new Error("bad status");
  const { err, confirmationStatus } = s as { err: unknown; confirmationStatus?: unknown };
  if (err !== null && typeof err !== "string" && (typeof err !== "object" || Array.isArray(err))) throw new Error("bad status error");
  if (confirmationStatus !== "finalized") return { state: "unknown" };
  return err === null ? { state: "landed" } : { state: "failed", error: JSON.stringify(err).slice(0, 200) };
}

/** sent: the node took the transaction and forwards it. refused: the node's simulation failed or the signature did not verify, so it did not forward it. */
export type SendResult = { state: "sent" } | { state: "refused"; error: string };

/**
 * Sends a signed transaction through the node, which simulates it first and then forwards it
 * until its blockhash expires. Throws when there was no usable answer: it may have been sent.
 */
export async function sendSigned(call: Rpc, txBase64: string, signature: string): Promise<SendResult> {
  let result: unknown;
  try {
    result = await call("sendTransaction", [txBase64, { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed" }]);
  } catch (e) {
    const { code, message, data } = e as { code?: unknown; message?: string; data?: { err?: unknown } };
    // -32002 preflight (simulation) failed, -32003 signature verification failed. Others (a rate limit, an unhealthy node) say nothing of the transaction.
    if (code === -32002 || code === -32003) {
      const why = data?.err != null ? ` (${JSON.stringify(data.err)})` : "";
      return { state: "refused", error: `${String(message).replace(/^Solana RPC sendTransaction: /, "")}${why}`.slice(0, 200) };
    }
    throw e;
  }
  if (result !== signature) throw new Error("sendTransaction answered another signature");
  return { state: "sent" };
}

const LOOKUP_TABLE_PROGRAM = "AddressLookupTab1e1111111111111111111111111";
/** An address lookup table's account: a 56-byte header (its first 4 bytes the type, 1 for a table), then 32 bytes for each address, in slot order. */
const LOOKUP_TABLE_META = 56;

/** The addresses each lookup table holds, in slot order, from a getMultipleAccounts answer (base64) for `addresses`. A table missing or not well formed is left out. */
export function readLookupTables(addresses: string[], answer: unknown): Record<string, string[]> {
  const value = (answer as { value?: unknown } | null)?.value;
  if (!Array.isArray(value) || value.length !== addresses.length) throw new Error("bad accounts");
  const tables: Record<string, string[]> = {};
  value.forEach((account, i) => {
    const { owner, data } = (account ?? {}) as { owner?: unknown; data?: unknown };
    if (owner !== LOOKUP_TABLE_PROGRAM || !Array.isArray(data) || data[1] !== "base64" || typeof data[0] !== "string") return;
    const d = fromBase64(data[0]);
    if (d.length < LOOKUP_TABLE_META || (d.length - LOOKUP_TABLE_META) % 32 !== 0 || new DataView(d.buffer).getUint32(0, true) !== 1) return;
    tables[addresses[i]] = Array.from({ length: (d.length - LOOKUP_TABLE_META) / 32 }, (_, j) => base58(d.subarray(LOOKUP_TABLE_META + 32 * j, LOOKUP_TABLE_META + 32 * (j + 1))));
  });
  return tables;
}

/** The addresses each of these lookup tables holds. Tables only grow, so a slot read now is the slot a transaction named. */
export async function lookupTables(call: Rpc, addresses: string[]) {
  return readLookupTables(addresses, await call("getMultipleAccounts", [addresses, { encoding: "base64", commitment: "confirmed" }]));
}
