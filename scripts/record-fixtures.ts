// Records real /coins/{id}/tickers?depth=true responses as test fixtures.
//   opr node scripts/record-fixtures.ts [coin-id ...]
// Run with opr (needs CG_API_KEY). Writes response bodies only; the key never touches disk.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { fetchAllTickers, tickersQuery } from "../src/lib/coingecko/tickers.ts";
import type { TickersPage } from "../src/lib/coingecko/types.ts";

// The ten tokens from the 3 Dec probes.
const DEFAULT_COINS = [
  "jupiter-exchange-solana", "bonk", "dogwifcoin", "pyth-network", "jito-governance-token",
  "raydium", "drift-protocol", "kamino", "popcat", "orca",
];

const key = process.env.CG_API_KEY ?? "";
const root = join(import.meta.dirname, "..", "fixtures", "coingecko", "tickers");
const coins = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_COINS;

for (const coin of coins) {
  const dir = join(root, coin);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const recordedAt = new Date().toISOString();
  const result = await fetchAllTickers(coin, async (id, page) => {
    const body = await cgGet<TickersPage>(key, `/coins/${id}/tickers`, tickersQuery(page));
    await writeFile(join(dir, `page-${page}.json`), JSON.stringify(body, null, 1));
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
  console.log(`${coin}: ${result.tickers.length} tickers, ${result.pagesRead} page(s)`);
}
