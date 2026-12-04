// The depth strip's cells, shared by the token page, the mini strips and the share card (R11).
import type { StripVenue } from "../api.ts";
import type { Venue } from "./venues.ts";

/** Venues under this share of the total are grouped by side (land or water) and type. */
export const GROUP_BELOW = 0.02;

export interface Cell {
  key: string;
  name: string;
  type: Venue["type"];
  usd: number;
  land: boolean;
}

export function cells(venues: StripVenue[], land: boolean, total: number): Cell[] {
  const out: Cell[] = [];
  const small: Record<Venue["type"], StripVenue[]> = { exchange: [], solana_pool: [] };
  for (const v of venues) {
    if (v.sellDepthUsd / total >= GROUP_BELOW) out.push({ key: v.id, name: v.name, type: v.type, usd: v.sellDepthUsd, land });
    else small[v.type].push(v);
  }
  for (const type of ["exchange", "solana_pool"] as const) {
    const vs = small[type];
    if (vs.length === 1) out.push({ key: vs[0].id, name: vs[0].name, type, usd: vs[0].sellDepthUsd, land });
    if (vs.length > 1) {
      out.push({
        key: `${land ? "land" : "water"}-${type}`,
        name: `${vs.length} more ${type === "exchange" ? "exchanges" : "Solana pools"}`,
        type,
        usd: vs.reduce((a, v) => a + v.sellDepthUsd, 0),
        land,
      });
    }
  }
  return out;
}

/** Knocked-out venues first, as land, then the water that is left. */
export function layout(venues: StripVenue[], ko: Set<string>) {
  const total = venues.reduce((a, v) => a + v.sellDepthUsd, 0);
  const land = cells(
    venues.filter((v) => ko.has(v.id)),
    true,
    total,
  );
  return { total, all: [...land, ...cells(venues.filter((v) => !ko.has(v.id)), false, total)] };
}
