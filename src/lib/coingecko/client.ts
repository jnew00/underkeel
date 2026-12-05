// Server-side CoinGecko client (Worker and Node scripts). The caller passes the
// key; it is only ever sent in the request header, never logged or returned.

export const CG_BASE = "https://pro-api.coingecko.com/api/v3";

// Plan limit is 500 calls/minute, shared with another project. From this process: up to BURST
// calls at once, then one every 200 ms, so at most 400 in any minute, and a wallet (about 90
// calls) is not read one call at a time. `slot` is when the next call may go once the burst is spent.
const MIN_GAP_MS = 200;
const BURST = 100;
let slot = 0;

async function waitForSlot() {
  const now = Date.now();
  slot = Math.max(slot, now - (BURST - 1) * MIN_GAP_MS);
  const at = slot;
  slot += MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

// Calls sent from this process since they were last taken, for the Worker's call budget (budget.ts).
let sent = 0;
export function takeCallCount() {
  const n = sent;
  sent = 0;
  return n;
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

export interface CgOptions {
  /** For a request someone is waiting on: one retry a second after a 429, then fail, where a job waits up to 30 s. */
  quick?: boolean;
}

export async function cgGet<T>(key: string, path: string, query?: URLSearchParams, opts: CgOptions = {}): Promise<T> {
  if (!key) throw new Error("CG_API_KEY is not set");
  const url = `${CG_BASE}${path}${query ? `?${query}` : ""}`;
  for (let attempt = 0; ; attempt++) {
    await waitForSlot();
    sent++;
    const res = await fetch(url, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 && attempt < (opts.quick ? 1 : 3)) {
      await new Promise((r) => setTimeout(r, opts.quick ? 1000 : 5000 * (attempt + 1)));
      continue;
    }
    throw new CoinGeckoError(res.status, path);
  }
}
