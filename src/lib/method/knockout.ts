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

export type CostToSell =
  | { kind: "estimate"; sizeUsd: number; impactPct: number }
  | { kind: "exceeds"; sizeUsd: number; multiple: number }
  | { kind: "unavailable"; sizeUsd: number };

/**
 * PRD method step 6. Surviving depth S is what it costs to push the price down
 * 2%. A sale X <= S is shown as an approximate impact of 2% × X / S; a larger
 * sale only as a multiple of S, with no price estimate.
 */
export function costToSell(sizeUsd: number, survivingUsd: number): CostToSell {
  if (!(survivingUsd > 0)) return { kind: "unavailable", sizeUsd };
  if (sizeUsd <= survivingUsd) return { kind: "estimate", sizeUsd, impactPct: (2 * sizeUsd) / survivingUsd };
  return { kind: "exceeds", sizeUsd, multiple: sizeUsd / survivingUsd };
}
