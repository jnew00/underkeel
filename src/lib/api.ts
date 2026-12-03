import type { VenueMap } from "./method/venues.ts";

/** Body of GET /api/token/:id. The browser derives views, scores and knock-outs from `map`. */
export type TokenReport =
  | { ok: true; map: VenueMap; fetchedAt: string; pagesRead: number; hitPageCap: boolean }
  | { ok: false; status: number };

export const COIN_ID = /^[a-z0-9-]{1,100}$/;
