import type { Ticker } from "../coingecko/types.ts";
import {
  classifyTicker,
  pairLabel,
  type ClassifiedTicker,
  type ExcludeReason,
  type VenueType,
} from "./classify.ts";
import { trustVerdict, type TrustVerdict } from "./trust.ts";

export interface Venue {
  /** market.identifier; stable, used in knock-out URLs. */
  id: string;
  name: string;
  type: VenueType;
  pairs: string[];
  sellDepthUsd: number;
  volumeUsd: number;
  /** Median bid-ask spread of the venue's counted tickers. */
  spreadPct: number | null;
  depthToVolume: number | null;
  trust: TrustVerdict;
}

export interface ExcludedTicker {
  venueId: string;
  venueName: string;
  pair: string;
  reasons: ExcludeReason[];
  sellDepthUsd: number | null;
  volumeUsd: number;
}

export interface VenueMap {
  coinId: string;
  name: string;
  /** All counted venues, deepest first. */
  venues: Venue[];
  excluded: ExcludedTicker[];
  tickerCount: number;
  marketCapUsd: number | null;
  /** Latest last_fetch_at across tickers: when CoinGecko last read the venues. */
  dataAsOf: string | null;
}

export type DepthView = "reported" | "trusted";

/**
 * Groups tickers into venues. Exchanges and Solana DEXs are both grouped by
 * market.identifier: DEX tickers carry no pool address (trade_url is a swap
 * link), so pools cannot yet be listed one by one. Stale, anomalous,
 * other-chain and depthless tickers are left out and returned in `excluded`.
 */
export function buildVenueMap(coinId: string, name: string, tickers: Ticker[]): VenueMap {
  const groups = new Map<string, ClassifiedTicker[]>();
  const excluded: ExcludedTicker[] = [];
  let marketCapUsd: number | null = null;
  let dataAsOf: string | null = null;

  for (const t of tickers) {
    if (marketCapUsd === null && typeof t.coin_mcap_usd === "number") marketCapUsd = t.coin_mcap_usd;
    if (t.last_fetch_at && (dataAsOf === null || t.last_fetch_at > dataAsOf)) dataAsOf = t.last_fetch_at;

    const c = classifyTicker(t, coinId);
    if (c.reasons.length > 0) {
      excluded.push({
        venueId: t.market.identifier,
        venueName: t.market.name,
        pair: pairLabel(c),
        reasons: c.reasons,
        sellDepthUsd: c.sellDepthUsd,
        volumeUsd: c.volumeUsd,
      });
      continue;
    }
    const list = groups.get(t.market.identifier) ?? [];
    list.push(c);
    groups.set(t.market.identifier, list);
  }

  const venues: Venue[] = [];
  for (const [id, list] of groups) {
    const sellDepthUsd = sum(list.map((c) => c.sellDepthUsd ?? 0));
    const volumeUsd = sum(list.map((c) => c.volumeUsd));
    venues.push({
      id,
      name: list[0].ticker.market.name,
      type: list[0].kind === "solana_dex" ? "solana_dex" : "exchange",
      pairs: list.map(pairLabel),
      sellDepthUsd,
      volumeUsd,
      spreadPct: median(list.map((c) => c.spreadPct).filter((s): s is number => s !== null)),
      depthToVolume: volumeUsd > 0 ? sellDepthUsd / volumeUsd : null,
      trust: trustVerdict(sellDepthUsd, volumeUsd),
    });
  }
  venues.sort((a, b) => b.sellDepthUsd - a.sellDepthUsd || a.id.localeCompare(b.id));

  return { coinId, name, venues, excluded, tickerCount: tickers.length, marketCapUsd, dataAsOf };
}

export function venuesInView(map: VenueMap, view: DepthView): Venue[] {
  return view === "reported" ? map.venues : map.venues.filter((v) => v.trust.trusted);
}

export function totalDepth(venues: Venue[]): number {
  return sum(venues.map((v) => v.sellDepthUsd));
}

export function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
