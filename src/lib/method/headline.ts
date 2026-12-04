import { dependence, type Dependence } from "./dependence.ts";
import { knockOut } from "./knockout.ts";
import { sum, totalDepth, venuesInView, type DepthView, type Venue, type VenueMap } from "./venues.ts";

/** The token page's figures: counted and quoted depth, what separates them, and the largest venue. */
export interface Headline {
  view: DepthView;
  venueCount: number;
  /** Depth in the view. */
  totalUsd: number;
  quotedUsd: number;
  dependence: Dependence | null;
  /** Largest venue in the view; null when no venue has depth. */
  top: Venue | null;
  /** Depth left in the view with `top` gone. */
  survivingUsd: number;
  /** Counted depth by kind. quotedUsd − idleUsd − poolCutUsd = countedUsd. */
  parts: {
    countedUsd: number;
    poolsUsd: number;
    measuredUsd: number;
    estimatedUsd: number;
    activeUsd: number;
    activeCount: number;
    idleUsd: number;
    idleCount: number;
    /** Quoted pool depth less counted pool depth; negative when Jupiter measured more. */
    poolCutUsd: number;
  };
  /** Where trading happens: Solana pools' share of quoted and counted depth, and of 24h volume over all venues. */
  pools: { quotedShare: number | null; countedShare: number | null; volumeShare: number | null };
  /** Idle exchanges, deepest first. */
  idle: Venue[];
}

export function headline(map: VenueMap, view: DepthView): Headline {
  const venues = venuesInView(map, view);
  const dep = dependence(venues);
  const top = dep ? venues.find((v) => v.id === dep.topVenueId)! : null;
  const ko = knockOut(venues, top ? [top.id] : []);
  const counted = venuesInView(map, "counted");
  const countedPools = counted.filter((v) => v.type === "solana_pool");
  const active = counted.filter((v) => v.type === "exchange");
  const idle = map.venues.filter((v) => v.idle);
  const quotedPools = map.venues.filter((v) => v.type === "solana_pool");
  const quotedUsd = totalDepth(map.venues);
  const countedUsd = totalDepth(counted);
  const poolsUsd = totalDepth(countedPools);
  const volume = sum(map.venues.map((v) => v.volumeUsd));
  return {
    view,
    venueCount: venues.length,
    totalUsd: ko.totalUsd,
    quotedUsd,
    dependence: dep,
    top,
    survivingUsd: ko.survivingUsd,
    parts: {
      countedUsd,
      poolsUsd,
      measuredUsd: totalDepth(countedPools.filter((v) => v.depthSource === "measured")),
      estimatedUsd: totalDepth(countedPools.filter((v) => v.depthSource === "estimated")),
      activeUsd: totalDepth(active),
      activeCount: active.length,
      idleUsd: totalDepth(idle),
      idleCount: idle.length,
      poolCutUsd: totalDepth(quotedPools) - poolsUsd,
    },
    pools: {
      quotedShare: quotedUsd > 0 ? totalDepth(quotedPools) / quotedUsd : null,
      countedShare: countedUsd > 0 ? poolsUsd / countedUsd : null,
      volumeShare: volume > 0 ? sum(quotedPools.map((v) => v.volumeUsd)) / volume : null,
    },
    idle,
  };
}
