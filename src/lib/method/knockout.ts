import { totalDepth, type Venue } from "./venues.ts";

export interface KnockOut {
  totalUsd: number;
  survivingUsd: number;
  lostUsd: number;
  /** 0-1. Null when there was no depth to lose. */
  fractionLost: number | null;
  /** Requested IDs that matched a venue in the set. */
  removedIds: string[];
}

export function knockOut(venues: Venue[], removed: Iterable<string>): KnockOut {
  const ids = new Set(removed);
  const totalUsd = totalDepth(venues);
  const gone = venues.filter((v) => ids.has(v.id));
  const lostUsd = totalDepth(gone);
  return {
    totalUsd,
    survivingUsd: totalUsd - lostUsd,
    lostUsd,
    fractionLost: totalUsd > 0 ? lostUsd / totalUsd : null,
    removedIds: gone.map((v) => v.id),
  };
}

export type Preset = "largest" | "exchanges" | "solana_pools";

export function presetIds(venues: Venue[], preset: Preset): string[] {
  if (preset === "exchanges") return venues.filter((v) => v.type === "exchange").map((v) => v.id);
  if (preset === "solana_pools") return venues.filter((v) => v.type === "solana_pool").map((v) => v.id);
  if (venues.length === 0) return [];
  let top = venues[0];
  for (const v of venues) if (v.sellDepthUsd > top.sellDepthUsd) top = v;
  return [top.id];
}

/**
 * PRD method step 6: a sale of X against depth D, as X ÷ D. At most 1, the sale uses that share
 * of the depth within 2% of the price; above 1, it is larger than the depth and no price is given.
 * Null when there is no depth. (Until 4 Dec this gave a linear price impact, 2% × X ÷ D, a
 * precision the single ±2% point does not have.)
 */
export function saleRatio(sizeUsd: number, depthUsd: number): number | null {
  return depthUsd > 0 ? sizeUsd / depthUsd : null;
}
