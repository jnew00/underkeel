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
    const res = await cgGet<SearchResponse>(env.CG_API_KEY, "/search", new URLSearchParams({ query }), { quick: true });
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
    return hitFromTokenInfo(await cgGet<TokenInfo>(env.CG_API_KEY, `/onchain/networks/solana/tokens/${mint}/info`, undefined, { quick: true }));
  } catch (e) {
    if (e instanceof CoinGeckoError && e.status === 404) return null;
    throw e;
  }
}

export interface CoinRow {
  coinId: string;
  mint: string;
  name: string;
  symbol: string;
}
// A coin's mint, name and symbol rarely change: rows are kept 10 minutes per isolate (a coin not
// found, 1 minute), so a token page and its link preview cost no D1 read for them.
const ROW_TTL_MS = 600_000;
const NO_ROW_TTL_MS = 60_000;
const MAX_ROWS = 500;
const rows = new Map<string, { at: number; row: CoinRow | null }>();
const mints = new Map<string, { at: number; coinId: string }>();

/**
 * The coin's row in coin_mints, or null when it has no Solana address. With `fill`, an empty table
 * (before the first refresh) is filled from CoinGecko first (1 call); without, D1 alone is read.
 */
export async function coinRow(env: Env, coinId: string, fill = true): Promise<CoinRow | null> {
  const hit = rows.get(coinId);
  if (hit && Date.now() - hit.at < (hit.row ? ROW_TTL_MS : NO_ROW_TTL_MS)) return hit.row;
  const db = drizzle(env.DB);
  const read = () =>
    db
      .select({ coinId: coinMints.coinId, mint: coinMints.mint, name: coinMints.name, symbol: coinMints.symbol })
      .from(coinMints)
      .where(eq(coinMints.coinId, coinId))
      .get();
  let row = (await read()) ?? null;
  if (!row) {
    // Not kept: the table may be empty, where every coin is missing until someone fills it.
    if (!fill) return null;
    if ((await listedAt(db)) === null) {
      await refreshCoinMints(env);
      row = (await read()) ?? null;
    }
  }
  rows.delete(coinId);
  rows.set(coinId, { at: Date.now(), row });
  if (rows.size > MAX_ROWS) rows.delete(rows.keys().next().value!);
  return row;
}

/** The coin behind a mint, from coin_mints alone; null when it is not a listed coin (or listed since the last refresh). */
export async function coinOfMint(env: Env, mint: string): Promise<string | null> {
  const hit = mints.get(mint);
  if (hit && Date.now() - hit.at < ROW_TTL_MS) return hit.coinId;
  const row = await drizzle(env.DB).select({ id: coinMints.coinId }).from(coinMints).where(eq(coinMints.mint, mint)).get();
  if (!row) return null;
  mints.delete(mint);
  mints.set(mint, { at: Date.now(), coinId: row.id });
  if (mints.size > MAX_ROWS) mints.delete(mints.keys().next().value!);
  return row.id;
}

/** The coin's Solana mint from coin_mints, or null. */
export const mintOf = async (env: Env, coinId: string) => (await coinRow(env, coinId))?.mint ?? null;

/** The coin's name and symbol from coin_mints, without calling CoinGecko; null when not listed. */
export async function coinLabel(env: Env, coinId: string) {
  const row = await coinRow(env, coinId, false);
  return row ? { name: row.name, symbol: row.symbol } : null;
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
