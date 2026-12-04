// Records real Jupiter quotes for the cross-check test (R7) into fixtures/jupiter/<pool>.json.
//   opr node scripts/record-jupiter-fixtures.ts [coin-id ...]
// For each coin: its Solana pools from CoinGecko (1 call, with token decimals), then
// checkPool on the two largest pools Jupiter can quote, saving every quote in order.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { poolsPath, toPools } from "../src/lib/coingecko/pools.ts";
import type { CoinListEntry, PoolsResponse } from "../src/lib/coingecko/types.ts";
import { JUPITER_LABELS, jupiterQuoter, type Quoter } from "../src/lib/jupiter.ts";
import { checkPool } from "../src/lib/method/crosscheck.ts";
import { DEX_DEPTH_SHARE_OF_RESERVE } from "../src/lib/method/pools.ts";

const coins = process.argv.slice(2).length ? process.argv.slice(2) : ["kamino", "dogwifcoin", "meteora"];
const root = join(import.meta.dirname, "..", "fixtures");
const list: CoinListEntry[] = JSON.parse(await readFile(join(root, "coingecko", "search", "coins-list-solana.json"), "utf8"));
const mints = new Map(list.map((c) => [c.id, c.platforms.solana!]));
await mkdir(join(root, "jupiter"), { recursive: true });
const live = jupiterQuoter();

for (const coin of coins) {
  const mint = mints.get(coin)!;
  const res = await cgGet<PoolsResponse & { data: { attributes: { token_price_usd?: string } }[]; included?: { attributes: { address: string; decimals: number } }[] }>(
    process.env.CG_API_KEY ?? "",
    poolsPath(mint),
    new URLSearchParams({ include: "base_token,quote_token" }),
  );
  const decimals = res.included!.find((t) => t.attributes.address === mint)!.attributes.decimals;
  const pools = toPools(res)
    .map((p, i) => ({ p, price: Number(res.data[i].attributes.token_price_usd) }))
    .filter(({ p }) => JUPITER_LABELS[p.dexId] && p.reserveUsd)
    .sort((a, b) => b.p.reserveUsd! - a.p.reserveUsd!)
    .slice(0, 2);
  for (const { p, price } of pools) {
    const input = {
      pool: p.address,
      tokenMint: mint,
      quoteMint: p.mints[0] === mint ? p.mints[1] : p.mints[0],
      decimals,
      priceUsd: price,
      reportedUsd: DEX_DEPTH_SHARE_OF_RESERVE * p.reserveUsd!,
      dexes: JUPITER_LABELS[p.dexId],
    };
    const calls: unknown[] = [];
    const recording: Quoter = async (inputMint, outputMint, amount, dexes) => {
      const response = await live(inputMint, outputMint, amount, dexes);
      calls.push({ inputMint, outputMint, amount: amount.toString(), dexes, response });
      return response;
    };
    const result = await checkPool(input, recording);
    await writeFile(
      join(root, "jupiter", `${p.address}.json`),
      JSON.stringify({ recorded_at: new Date().toISOString(), coin, pool: p.name, input, calls, result }, null, 1) + "\n",
    );
    console.log(`${coin} ${p.name} ${p.address.slice(0, 6)}: ${result.status} ${"jupiterUsd" in result ? Math.round(result.jupiterUsd) : ""} (${result.quotes} quotes)`);
  }
}
