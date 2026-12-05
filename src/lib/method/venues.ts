import type { Ticker } from "../coingecko/types.ts";
import {
  classifyTicker,
  pairLabel,
  type ClassifiedTicker,
  type ExcludeReason,
  type VenueType,
} from "./classify.ts";
import type { PoolInfo } from "../coingecko/pools.ts";
import { countedDepth, DEX_DEPTH_SHARE_OF_RESERVE, matchPools } from "./pools.ts";
import { isIdle } from "./turnover.ts";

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
  /** Depth ÷ 24h volume: the days of the venue's own trading its depth equals. */
  depthToVolume: number | null;
  /** Exchanges only: the book is larger than a day of the exchange's trading (turnover.ts), so it is left out of counted depth. False for pools. */
  idle: boolean;
  /** Solana pools: the onchain pool this ticker was matched to; null when no pool matched. */
  pool?: { address: string; dexId: string; reserveUsd: number | null } | null;
  /** Solana pools: the latest converged Jupiter check (R7), added by withChecks. */
  check?: { reportedUsd: number; jupiterUsd: number; checkedAt: string };
  /** Counted view, pools only: where sellDepthUsd came from (see countedDepth), and CoinGecko's figure. */
  depthSource?: "measured" | "estimated";
  quotedDepthUsd?: number;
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
  /** Set when the token has no CoinGecko coin page: the map is its Solana pools alone (poolsVenueMap). */
  unlisted?: { poolsSkipped: number };
}

/** Quoted: depth as CoinGecko lists it. Counted: what we count after checking each venue. */
export type DepthView = "counted" | "quoted";

/**
 * Builds the venues. Exchanges are grouped by market.identifier. Each Solana DEX
 * ticker is one pool (a DEX lists one ticker per pool, e.g. four ORCA/USDC
 * Whirlpools): its id is the pool address when it matches one of `pools`,
 * otherwise the DEX, pair and rank. Stale, anomalous, other-chain and depthless
 * tickers are left out and returned in `excluded`.
 */
export function buildVenueMap(coinId: string, name: string, tickers: Ticker[], pools: PoolInfo[] = []): VenueMap {
  const groups = new Map<string, ClassifiedTicker[]>();
  const dex: ClassifiedTicker[] = [];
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
    if (c.kind === "solana_dex") {
      dex.push(c);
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
      type: "exchange",
      pairs: list.map(pairLabel),
      sellDepthUsd,
      volumeUsd,
      spreadPct: median(list.map((c) => c.spreadPct).filter((s): s is number => s !== null)),
      depthToVolume: volumeUsd > 0 ? sellDepthUsd / volumeUsd : null,
      idle: isIdle(sellDepthUsd, volumeUsd),
    });
  }

  const matched = matchPools(dex, pools);
  const unmatchedIds = new Map<string, number>();
  for (const c of [...dex].sort((a, b) => b.volumeUsd - a.volumeUsd)) {
    const t = c.ticker;
    const pool = matched.get(c) ?? null;
    let id: string;
    if (pool) id = pool.address;
    else {
      // No pool address: DEX and pair, numbered by volume when a DEX has several pools of the pair.
      const key = `${t.market.identifier}:${t.base}/${t.target}`;
      const n = (unmatchedIds.get(key) ?? 0) + 1;
      unmatchedIds.set(key, n);
      id = n === 1 ? key : `${key}#${n}`;
    }
    const sellDepthUsd = c.sellDepthUsd ?? 0;
    venues.push({
      id,
      // A DEX can have several pools of one pair (fee tiers), so pool names carry the address start.
      name: pool ? `${t.market.name} ${pool.name} · ${pool.address.slice(0, 4)}` : `${t.market.name} ${pairLabel(c)}`,
      type: "solana_pool",
      pairs: [pairLabel(c)],
      sellDepthUsd,
      volumeUsd: c.volumeUsd,
      spreadPct: c.spreadPct,
      depthToVolume: c.volumeUsd > 0 ? sellDepthUsd / c.volumeUsd : null,
      idle: false,
      pool: pool && { address: pool.address, dexId: pool.dexId, reserveUsd: pool.reserveUsd },
    });
  }
  venues.sort(byDepth);

  return { coinId, name, venues, excluded, tickerCount: tickers.length, marketCapUsd, dataAsOf };
}

/** Wrapped SOL, USDC and USDT: the assets a pool's reserve can be valued in. */
export const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

/**
 * The venue map of a token with no CoinGecko coin page, from its Solana pools alone (no tickers,
 * so no exchanges). Each pool's quoted depth is 2% of its reserve, the figure CoinGecko's DEX
 * tickers carry; counted depth then estimates it as for any unmeasured pool. Only pools against
 * SOL, USDC or USDT with a reserve are kept: a reserve priced in another thin token says nothing
 * about what a sale returns.
 */
export function poolsVenueMap(mint: string, name: string, pools: PoolInfo[]): VenueMap {
  const kept = pools.filter((p) => (p.reserveUsd ?? 0) > 0 && p.mints.some((m) => m !== mint && QUOTE_MINTS.has(m)));
  const venues = kept.map((p): Venue => {
    const sellDepthUsd = DEX_DEPTH_SHARE_OF_RESERVE * p.reserveUsd!;
    const volumeUsd = p.volumeUsd ?? 0;
    return {
      id: p.address,
      name: `${p.dexName ?? p.dexId} ${p.name} · ${p.address.slice(0, 4)}`,
      type: "solana_pool",
      pairs: [p.name],
      sellDepthUsd,
      volumeUsd,
      spreadPct: null,
      depthToVolume: volumeUsd > 0 ? sellDepthUsd / volumeUsd : null,
      idle: false,
      pool: { address: p.address, dexId: p.dexId, reserveUsd: p.reserveUsd },
    };
  });
  venues.sort(byDepth);
  return {
    coinId: mint,
    name,
    venues,
    excluded: [],
    tickerCount: 0,
    marketCapUsd: null,
    dataAsOf: null,
    unlisted: { poolsSkipped: pools.length - kept.length },
  };
}

const byDepth = (a: Venue, b: Venue) => b.sellDepthUsd - a.sellDepthUsd || a.id.localeCompare(b.id);

/**
 * Quoted: every venue as CoinGecko lists it. Counted: active exchanges at their reported depth,
 * and every Solana pool at its measured or estimated depth (countedDepth). Idle exchanges are left out.
 */
export function venuesInView(map: VenueMap, view: DepthView): Venue[] {
  if (view === "quoted") return map.venues;
  return map.venues
    .filter((v) => !v.idle)
    .map((v) => {
      const d = countedDepth(v);
      return d.source === "reported" ? v : { ...v, sellDepthUsd: d.usd, depthSource: d.source, quotedDepthUsd: v.sellDepthUsd };
    })
    .sort(byDepth);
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
