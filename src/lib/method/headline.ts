import { dependence, type Dependence } from "./dependence.ts";
import { costToSell, knockOut, type CostToSell } from "./knockout.ts";
import { totalDepth, venuesInView, type DepthView, type Venue, type VenueMap } from "./venues.ts";

export const HEADLINE_SALE_USD = 100_000;

/** The token page's one-line answer: what is lost if the largest venue goes away. */
export interface Headline {
  view: DepthView;
  venueCount: number;
  totalUsd: number;
  reportedUsd: number;
  dependence: Dependence | null;
  /** Largest venue in the view; null when no venue reports depth. */
  top: Venue | null;
  /** Depth left with `top` gone. */
  survivingUsd: number;
  /** A HEADLINE_SALE_USD sale into the surviving depth. */
  sale: CostToSell;
  /** Reported depth that fails the trust test, with its deepest venue. Null when every venue passes. */
  untrusted: { totalUsd: number; fractionOfReported: number; largest: Venue } | null;
}

export function headline(map: VenueMap, view: DepthView): Headline {
  const venues = venuesInView(map, view);
  const dep = dependence(venues);
  const top = dep ? venues.find((v) => v.id === dep.topVenueId)! : null;
  const ko = knockOut(venues, top ? [top.id] : []);
  const failing = map.venues.filter((v) => !v.trust.trusted); // deepest first
  const failingUsd = totalDepth(failing);
  return {
    view,
    venueCount: venues.length,
    totalUsd: ko.totalUsd,
    reportedUsd: totalDepth(map.venues),
    dependence: dep,
    top,
    survivingUsd: ko.survivingUsd,
    sale: costToSell(HEADLINE_SALE_USD, ko.survivingUsd),
    untrusted:
      failingUsd > 0
        ? { totalUsd: failingUsd, fractionOfReported: failingUsd / totalDepth(map.venues), largest: failing[0] }
        : null,
  };
}
