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
export class JupiterRateLimit extends Error {}

/**
 * What swapping `amountRaw` of `inputMint` returns in raw units of `outputMint` now, by Jupiter's
 * best route across every DEX. Null when there is no route. Called from the browser as well:
 * Jupiter's quote API is public and needs no key. Keyless callers must stay under 0.5 requests a
 * second (KEYLESS_GAP_MS).
 */
export async function quoteOut(inputMint: string, outputMint: string, amountRaw: string, signal?: AbortSignal): Promise<bigint | null> {
  const q = new URLSearchParams({ inputMint, outputMint, amount: amountRaw, slippageBps: "50" });
  const res = await fetch(`${JUPITER_QUOTE_URL}?${q}`, { signal });
  if (res.status === 429) throw new JupiterRateLimit();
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
