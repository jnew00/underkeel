// Exit plan (PRD method step 6): a sale against the depth within 2% and against a day's trading,
// by three routes out. No price is estimated.
import { totalDepth, type Venue } from "./venues.ts";

/** The share of a day's trading a seller is taken to sell without becoming the market. */
export const PARTICIPATION = 0.1;

/** Days to sell `sizeUsd` at PARTICIPATION of the last 24 h of trading. Null when nothing traded. */
export function daysToExit(sizeUsd: number, volumeUsd: number): number | null {
  return volumeUsd > 0 ? sizeUsd / (PARTICIPATION * volumeUsd) : null;
}

export interface ExitRoute {
  key: "all" | "pools" | "without";
  venueCount: number;
  depthUsd: number;
  volumeUsd: number;
}

/**
 * The venues of a view as three routes: all of them, the Solana pools not in `removed` (where a
 * wallet sells, with no exchange account), and all but `removed` (or, with none of them in the
 * view, all but the deepest).
 */
export function exitRoutes(venues: Venue[], removed: Set<string>): ExitRoute[] {
  // Ids not in the view (a shared link from before a pool was re-keyed) remove nothing.
  const known = venues.filter((v) => removed.has(v.id));
  const gone = new Set((known.length > 0 ? known : venues.slice(0, 1)).map((v) => v.id));
  const route = (key: ExitRoute["key"], vs: Venue[]): ExitRoute => ({
    key,
    venueCount: vs.length,
    depthUsd: totalDepth(vs),
    volumeUsd: vs.reduce((n, v) => n + v.volumeUsd, 0),
  });
  return [
    route("all", venues),
    route("pools", venues.filter((v) => v.type === "solana_pool" && !removed.has(v.id))),
    route("without", venues.filter((v) => !gone.has(v.id))),
  ];
}
