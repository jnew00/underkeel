// Leaderboard (R9): the largest Solana tokens ranked by how much of their ±2% sell depth
// sits on one venue, scored as on the token page (headline, dependence).
import type { LeaderboardEntry, LeaderView, StripVenue } from "../api.ts";
import { headline } from "./headline.ts";
import { venuesInView, type DepthView, type Venue, type VenueMap } from "./venues.ts";

/** Venues under this share of depth are grouped into one strip cell per type, as on the token page. */
const GROUP_BELOW = 0.02;

export function leaderView(map: VenueMap, view: DepthView): LeaderView | null {
  const h = headline(map, view);
  if (!h.top || !h.dependence) return null;
  return {
    venueCount: h.venueCount,
    totalUsd: h.totalUsd,
    score: h.dependence.score,
    label: h.dependence.label,
    top: { id: h.top.id, name: h.top.name, type: h.top.type },
    topShare: h.dependence.topShare,
    survivingUsd: h.survivingUsd,
    strip: stripVenues(venuesInView(map, view), h.totalUsd, h.top.id),
  };
}

/**
 * Venues of 2% or more one by one, deepest first, then the rest as one cell per type. The top venue
 * always stands alone, so the strip can knock it out. Depths sum to the total.
 */
export function stripVenues(venues: Venue[], totalUsd: number, topId: string): StripVenue[] {
  const out: StripVenue[] = [];
  const rest = { exchange: [] as Venue[], solana_pool: [] as Venue[] };
  for (const v of venues) {
    if (v.id === topId || v.sellDepthUsd / totalUsd >= GROUP_BELOW) out.push({ id: v.id, name: v.name, type: v.type, sellDepthUsd: v.sellDepthUsd });
    else rest[v.type].push(v);
  }
  for (const type of ["exchange", "solana_pool"] as const) {
    const vs = rest[type];
    if (vs.length === 1) out.push({ id: vs[0].id, name: vs[0].name, type, sellDepthUsd: vs[0].sellDepthUsd });
    if (vs.length > 1) {
      out.push({
        id: `more-${type}`,
        name: `${vs.length} more ${type === "exchange" ? "exchanges" : "Solana pools"}`,
        type,
        sellDepthUsd: vs.reduce((a, v) => a + v.sellDepthUsd, 0),
      });
    }
  }
  return out;
}

/**
 * Most dependent first: highest score, then more depth at stake (single-venue coins all score 100
 * with nothing left), then larger market cap.
 * Coins with no depth in the view go last, in market cap order.
 */
export function rankEntries(entries: LeaderboardEntry[], view: DepthView): LeaderboardEntry[] {
  const rank = (e: LeaderboardEntry) => e.marketCapRank ?? Infinity;
  return [...entries].sort((a, b) => {
    const x = a.views[view];
    const y = b.views[view];
    if (x && y) return y.score - x.score || y.totalUsd - x.totalUsd || rank(a) - rank(b);
    if (x || y) return x ? -1 : 1;
    return rank(a) - rank(b);
  });
}
