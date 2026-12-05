import { eq, inArray } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { coinMints } from "../db/schema.ts";
import type { SearchHit, SearchResult } from "../lib/api.ts";
import { cgGet, CoinGeckoError } from "../lib/coingecko/client.ts";
import type { CoinListEntry, SearchResponse, TokenInfo } from "../lib/coingecko/types.ts";
import { hitFromTokenInfo, rankSearch, SOLANA_ADDRESS, solanaCoins } from "../lib/search.ts";

const DAY_MS = 86_400_000;
// Rows go in as one JSON parameter per insert; D1 caps a value at 2 MB (2,000 rows is about 220 KB).
const ROWS_PER_INSERT = 2000;

// Answers are kept 60 s per isolate, as token reports are, so a repeated query costs no call.
const TTL_MS = 60_000;
const MAX_ENTRIES = 200;
const memo = new Map<string, { at: number; result: SearchResult & { ok: true } }>();

/** R1: a name or ticker goes to /search (1 call); a mint is looked up in coin_mints, then onchain (1 call). */
export async function search(env: Env, query: string): Promise<SearchResult> {
  const hit = memo.get(query);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
  const result = await lookup(env, query);
  if (result.ok) {
    memo.delete(query);
    memo.set(query, { at: Date.now(), result });
    if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value!);
  }
  return result;
}

async function lookup(env: Env, query: string): Promise<SearchResult> {
  const db = drizzle(env.DB);
  try {
    if ((await listedAt(db)) === null) await refreshCoinMints(env);
    if (SOLANA_ADDRESS.test(query)) {
      const hit = await byMint(env, db, query);
      return { ok: true, query, hits: hit ? [hit] : [], best: hit?.id ?? null };
    }
    const res = await cgGet<SearchResponse>(env.CG_API_KEY, "/search", new URLSearchParams({ query }));
    const ids = res.coins.map((c) => c.id);
    const rows = ids.length
      ? await db.select({ id: coinMints.coinId, mint: coinMints.mint }).from(coinMints).where(inArray(coinMints.coinId, ids))
      : [];
    return { ok: true, query, ...rankSearch(query, res.coins, new Map(rows.map((r) => [r.id, r.mint]))) };
  } catch (e) {
    return { ok: false, status: e instanceof CoinGeckoError ? e.status : 0 };
  }
}

async function byMint(env: Env, db: DrizzleD1Database, mint: string): Promise<SearchHit | null> {
  const row = await db.select().from(coinMints).where(eq(coinMints.mint, mint)).get();
  if (row) return { id: row.coinId, name: row.name, symbol: row.symbol, marketCapRank: null, mint };
  // Listed since the last refresh, or not a CoinGecko coin at all (then it opens by its mint, from its pools).
  try {
    return hitFromTokenInfo(await cgGet<TokenInfo>(env.CG_API_KEY, `/onchain/networks/solana/tokens/${mint}/info`));
  } catch (e) {
    if (e instanceof CoinGeckoError && e.status === 404) return null;
    throw e;
  }
}

/** The coin behind a mint, from coin_mints alone; null when it is not a listed coin (or listed since the last refresh). */
export async function coinOfMint(env: Env, mint: string): Promise<string | null> {
  const row = await drizzle(env.DB).select({ id: coinMints.coinId }).from(coinMints).where(eq(coinMints.mint, mint)).get();
  return row?.id ?? null;
}

/** The coin's Solana mint from coin_mints (filled on first use), or null. */
export async function mintOf(env: Env, coinId: string): Promise<string | null> {
  const db = drizzle(env.DB);
  if ((await listedAt(db)) === null) await refreshCoinMints(env);
  const row = await db.select({ mint: coinMints.mint }).from(coinMints).where(eq(coinMints.coinId, coinId)).get();
  return row?.mint ?? null;
}

/** The coin's name and symbol from coin_mints, without calling CoinGecko; null when not listed. */
export async function coinLabel(env: Env, coinId: string) {
  const row = await drizzle(env.DB)
    .select({ name: coinMints.name, symbol: coinMints.symbol })
    .from(coinMints)
    .where(eq(coinMints.coinId, coinId))
    .get();
  return row ?? null;
}

async function listedAt(db: DrizzleD1Database) {
  const row = await db.select({ at: coinMints.listedAt }).from(coinMints).limit(1).get();
  return row ? row.at.getTime() : null;
}

/** Replaces coin_mints from /coins/list (1 call) when it is empty or a day old. Returns rows written, or null if fresh. */
export async function refreshCoinMintsIfStale(env: Env) {
  const at = await listedAt(drizzle(env.DB));
  return at !== null && Date.now() - at < DAY_MS ? null : refreshCoinMints(env);
}

async function refreshCoinMints(env: Env) {
  const list = await cgGet<CoinListEntry[]>(env.CG_API_KEY, "/coins/list", new URLSearchParams({ include_platform: "true" }));
  const coins = solanaCoins(list);
  // Raw D1 here: drizzle's batch cannot carry a raw INSERT ... SELECT.
  const insert = env.DB.prepare(
    `INSERT INTO coin_mints (coin_id, mint, name, symbol, listed_at)
     SELECT json_extract(value, '$.id'), json_extract(value, '$.mint'), json_extract(value, '$.name'),
            json_extract(value, '$.symbol'), ?1
     FROM json_each(?2)`,
  );
  const now = Date.now();
  const inserts = [];
  for (let i = 0; i < coins.length; i += ROWS_PER_INSERT) {
    inserts.push(insert.bind(now, JSON.stringify(coins.slice(i, i + ROWS_PER_INSERT))));
  }
  await env.DB.batch([env.DB.prepare("DELETE FROM coin_mints"), ...inserts]);
  return coins.length;
}
