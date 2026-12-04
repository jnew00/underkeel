import type { PoolsResponse } from "./types.ts";

export const poolsPath = (mint: string) => `/onchain/networks/solana/tokens/${mint}/pools`;

/** A Solana pool from the onchain pools endpoint, with numbers parsed. */
export interface PoolInfo {
  address: string;
  name: string;
  dexId: string;
  /** The two token mints, as returned (base58, case kept). */
  mints: [string, string];
  reserveUsd: number | null;
  volumeUsd: number | null;
}

const mintOf = (id: string) => id.slice(id.indexOf("_") + 1); // "solana_<mint>"
const num = (s: string | null) => (s === null || s === "" ? null : Number(s));

export function toPools(res: PoolsResponse): PoolInfo[] {
  return res.data.map((p) => ({
    address: p.attributes.address,
    name: p.attributes.name,
    dexId: p.relationships.dex.data.id,
    mints: [mintOf(p.relationships.base_token.data.id), mintOf(p.relationships.quote_token.data.id)],
    reserveUsd: num(p.attributes.reserve_in_usd),
    volumeUsd: num(p.attributes.volume_usd.h24),
  }));
}
