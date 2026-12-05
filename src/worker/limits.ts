import { ipKey } from "../lib/ip.ts";
import { budgetOpen } from "./budget.ts";

/** rate: this client, or every client together, over a per-minute limit. budget: the Worker's CoinGecko calls for the hour or day are spent. */
export type Gate = "ok" | "rate" | "budget";

/**
 * Whether a request may spend CoinGecko calls. Per client (an IPv4 address or an IPv6 /64): 30
 * lookups or 3 wallets a minute. For all clients together at one Cloudflare location: 120 lookups
 * or 6 wallets a minute. Then the call budget (budget.ts). The global limit is asked only when the
 * client's own allows, so a refused client does not use up everyone's.
 */
export async function gate(env: Env, ip: string | undefined, kind: "lookup" | "wallet"): Promise<Gate> {
  const [own, all] = kind === "wallet" ? [env.WALLET_LIMIT, env.GLOBAL_WALLET_LIMIT] : [env.LOOKUP_LIMIT, env.GLOBAL_LOOKUP_LIMIT];
  const [mine, open] = await Promise.all([own.limit({ key: ipKey(ip) }), budgetOpen(env)]);
  if (!mine.success) return "rate";
  if (!open) return "budget";
  return (await all.limit({ key: "all" })).success ? "ok" : "rate";
}
