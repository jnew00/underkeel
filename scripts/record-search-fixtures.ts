// Records real responses for the search test (R1) into fixtures/coingecko/search/.
//   opr node scripts/record-search-fixtures.ts
// Seeds are the first 20 tokens of src/worker/watchlist.json, frozen into seeds.json.
// For each seed: /search by name and by ticker, and the onchain token info for its mint.
// /coins/list?include_platform=true is stored filtered to coins with a Solana address, with that address alone.
// About 61 calls.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import type { CoinListEntry } from "../src/lib/coingecko/types.ts";
import watchlist from "../src/worker/watchlist.json" with { type: "json" };

const key = process.env.CG_API_KEY ?? "";
const root = join(import.meta.dirname, "..", "fixtures", "coingecko", "search");
const write = (name: string, body: unknown) => writeFile(join(root, name), JSON.stringify(body, null, 1) + "\n");

await rm(root, { recursive: true, force: true });
await mkdir(join(root, "search"), { recursive: true });
await mkdir(join(root, "token-info"), { recursive: true });

const seeds = watchlist.tokens.slice(0, 20).map((t) => ({ coinId: t.coinId, name: t.name, ticker: t.symbol.toUpperCase(), mint: t.mint }));
let calls = 0;

const list = await cgGet<CoinListEntry[]>(key, "/coins/list", new URLSearchParams({ include_platform: "true" }));
calls++;
// Only the Solana address is kept; nothing reads the others, and secret scanners flag them.
const solana = list.filter((c) => c.platforms?.solana).map((c) => ({ ...c, platforms: { solana: c.platforms.solana } }));
await write("coins-list-solana.json", solana);

for (const s of seeds) {
  for (const query of [s.name, s.ticker]) {
    const body = await cgGet(key, "/search", new URLSearchParams({ query }));
    calls++;
    await write(join("search", `${encodeURIComponent(query.toLowerCase())}.json`), body);
  }
  const info = await cgGet(key, `/onchain/networks/solana/tokens/${s.mint}/info`);
  calls++;
  await write(join("token-info", `${s.mint}.json`), info);
}

await write("seeds.json", seeds);
await writeFile(
  join(root, "meta.json"),
  JSON.stringify(
    {
      recorded_at: new Date().toISOString(),
      seeds: "first 20 tokens of src/worker/watchlist.json (market cap order)",
      endpoints: ["/coins/list?include_platform=true", "/search?query=", "/onchain/networks/solana/tokens/{mint}/info"],
      coins_list: `${list.length} coins returned; ${solana.length} with a Solana address kept in coins-list-solana.json`,
      calls,
    },
    null,
    2,
  ) + "\n",
);
console.log(`${seeds.length} seeds, ${list.length} coins (${solana.length} on Solana), ${calls} calls`);
