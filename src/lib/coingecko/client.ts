// Server-side CoinGecko client. The key is read from CG_API_KEY and only ever
// sent in the request header; it is never logged or returned.

export const CG_BASE = "https://pro-api.coingecko.com/api/v3";

// Plan limit is 500 calls/minute, shared with another project. Space calls at
// least 150 ms apart from this process (at most 400/minute).
const MIN_GAP_MS = 150;
let nextSlot = 0;

async function waitForSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

export class CoinGeckoError extends Error {
  readonly status: number;
  readonly path: string;
  constructor(status: number, path: string) {
    super(`CoinGecko ${status} on ${path}`);
    this.status = status;
    this.path = path;
  }
}

export async function cgGet<T>(path: string, query?: URLSearchParams): Promise<T> {
  const key = process.env.CG_API_KEY;
  if (!key) throw new Error("CG_API_KEY is not set");
  const url = `${CG_BASE}${path}${query ? `?${query}` : ""}`;
  for (let attempt = 0; ; attempt++) {
    await waitForSlot();
    const res = await fetch(url, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
      continue;
    }
    throw new CoinGeckoError(res.status, path);
  }
}
