// Records real /coins/{id}/tickers?depth=true responses as test fixtures, and the
// coin's Solana pools (/onchain/networks/solana/tokens/{mint}/pools, page 1) as pools.json.
//   opr node scripts/record-fixtures.ts [coin-id ...]
//   opr node scripts/record-fixtures.ts --pools-only [coin-id ...]   (keeps the recorded tickers)
// Run with opr (needs CG_API_KEY). Writes response bodies only; the key never touches disk.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { fetchAllTickers, tickersQuery } from "../src/lib/coingecko/tickers.ts";
import { poolsPath } from "../src/lib/coingecko/pools.ts";
import type { CoinListEntry, TickersPage } from "../src/lib/coingecko/types.ts";

// The ten tokens from the 3 Dec probes.
const DEFAULT_COINS = [
  "jupiter-exchange-solana", "bonk", "dogwifcoin", "pyth-network", "jito-governance-token",
  "raydium", "drift-protocol", "kamino", "popcat", "orca",
];

const key = process.env.CG_API_KEY ?? "";
const root = join(import.meta.dirname, "..", "fixtures", "coingecko", "tickers");
const args = process.argv.slice(2);
const poolsOnly = args[0] === "--pools-only";
const named = poolsOnly ? args.slice(1) : args;
const coins = named.length ? named : DEFAULT_COINS;

// Mints from the recorded coin list (scripts/record-search-fixtures.ts), so no extra call.
const list: CoinListEntry[] = JSON.parse(
  await readFile(join(import.meta.dirname, "..", "fixtures", "coingecko", "search", "coins-list-solana.json"), "utf8"),
);
const mints = new Map(list.map((c) => [c.id, c.platforms.solana!]));

async function recordPools(coin: string, dir: string) {
  const mint = mints.get(coin);
  if (!mint) throw new Error(`${coin}: no Solana mint in the recorded coin list`);
  const body = await cgGet(key, poolsPath(mint));
  await writeFile(join(dir, "pools.json"), JSON.stringify(body, null, 1));
  await writeFile(
    join(dir, "pools.meta.json"),
    JSON.stringify({ recorded_at: new Date().toISOString(), endpoint: poolsPath(mint) }, null, 2) + "\n",
  );
}

for (const coin of coins) {
  const dir = join(root, coin);
  if (poolsOnly) {
    await recordPools(coin, dir);
    console.log(`${coin}: pools`);
    continue;
  }
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const recordedAt = new Date().toISOString();
  const result = await fetchAllTickers(coin, async (id, page) => {
    const body = await cgGet<TickersPage>(key, `/coins/${id}/tickers`, tickersQuery(page));
    // Trade links are left out: nothing reads them, and secret scanners read their `tokenIn=<mint>` as a key.
    const tickers = body.tickers.map(({ trade_url, token_info_url, ...t }) => t);
    await writeFile(join(dir, `page-${page}.json`), JSON.stringify({ ...body, tickers }, null, 1));
    return body;
  });
  const meta = {
    recorded_at: recordedAt,
    endpoint: `/coins/${coin}/tickers`,
    params: Object.fromEntries(tickersQuery(1)),
    pages_read: result.pagesRead,
    hit_page_cap: result.hitPageCap,
    tickers: result.tickers.length,
  };
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
  await recordPools(coin, dir);
  console.log(`${coin}: ${result.tickers.length} tickers, ${result.pagesRead} page(s)`);
}
