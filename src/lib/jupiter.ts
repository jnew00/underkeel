// Jupiter quotes for the pool cross-check (R7). Swap V1 /quote, because Swap V2 /order cannot
// restrict routing to one DEX or to direct routes; V1 is deprecated with no shutdown date
// (developers.jup.ag, checked 3 Dec 2026). Keyless use is limited to 0.5 requests a second.
export const JUPITER_QUOTE_URL = "https://api.jup.ag/swap/v1/quote";
const KEYLESS_GAP_MS = 2100;
const KEYED_GAP_MS = 1100;

export interface JupiterQuote {
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  routePlan: { percent: number; swapInfo: { ammKey: string; label: string; inAmount: string; outAmount: string } }[];
}

/** Sells `amountRaw` of `inputMint` for `outputMint` on the given DEXs, direct routes only. Null when there is no route. */
export type Quoter = (inputMint: string, outputMint: string, amountRaw: bigint, dexes: string[]) => Promise<JupiterQuote | null>;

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
    if (res.status === 400 || res.status === 404) return null; // no route for this pair and DEX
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
