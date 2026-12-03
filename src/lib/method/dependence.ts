import { totalDepth, type Venue } from "./venues.ts";

export type DependenceLabel = "spread" | "concentrated" | "single-venue";

export interface Dependence {
  /** 100 × the largest venue's share of depth, 0-100. */
  score: number;
  label: DependenceLabel;
  topVenueId: string;
  topShare: number;
  /** Sum of squared shares (Herfindahl index), 0-1. */
  hhi: number;
}

/** PRD: under 35 is spread, 35 to 65 is concentrated, over 65 is single-venue. */
export function labelFor(score: number): DependenceLabel {
  if (score < 35) return "spread";
  if (score <= 65) return "concentrated";
  return "single-venue";
}

/** Null when there is no depth to divide (never report a score of 0 as measured). */
export function dependence(venues: Venue[]): Dependence | null {
  const total = totalDepth(venues);
  if (!(total > 0)) return null;
  let top = venues[0];
  for (const v of venues) if (v.sellDepthUsd > top.sellDepthUsd) top = v;
  const topShare = top.sellDepthUsd / total;
  const score = 100 * topShare;
  const hhi = venues.reduce((acc, v) => acc + (v.sellDepthUsd / total) ** 2, 0);
  return { score, label: labelFor(score), topVenueId: top.id, topShare, hhi };
}
