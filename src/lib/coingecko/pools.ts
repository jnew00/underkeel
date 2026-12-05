import { cleanLabel } from "../format.ts";
import type { PoolsResponse } from "./types.ts";

export const poolsPath = (mint: string) => `/onchain/networks/solana/tokens/${mint}/pools`;
/** Adds the pools' tokens and DEX names, for a token with no CoinGecko coin page. */
export const poolsWithNames = () => new URLSearchParams({ include: "base_token,quote_token,dex" });

/** A Solana pool from the onchain pools endpoint, with numbers parsed. */
export interface PoolInfo {
  address: string;
  name: string;
  dexId: string;
  /** The DEX's display name, when the response included it. */
  dexName?: string;
  /** The two token mints, as returned (base58, case kept). */
  mints: [string, string];
  reserveUsd: number | null;
  volumeUsd: number | null;
}

const mintOf = (id: string) => id.slice(id.indexOf("_") + 1); // "solana_<mint>"
const num = (s: string | null | undefined) => (s == null || s === "" ? null : Number(s));

export function toPools(res: PoolsResponse): PoolInfo[] {
  const dexName = (id: string) => res.included?.find((i) => i.type === "dex" && i.id === id)?.attributes.name;
  return res.data.map((p) => ({
    address: p.attributes.address,
    // A pool is named after its tokens' symbols, which are on-chain metadata.
    name: cleanLabel(p.attributes.name, 80),
    dexId: p.relationships.dex.data.id,
    dexName: dexName(p.relationships.dex.data.id) === undefined ? undefined : cleanLabel(dexName(p.relationships.dex.data.id), 40),
    mints: [mintOf(p.relationships.base_token.data.id), mintOf(p.relationships.quote_token.data.id)],
    reserveUsd: num(p.attributes.reserve_in_usd),
    volumeUsd: num(p.attributes.volume_usd?.h24),
  }));
}
