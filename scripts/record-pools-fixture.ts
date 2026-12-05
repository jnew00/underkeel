// Records a real /onchain/networks/solana/tokens/{mint}/pools response, with its tokens and DEX
// names, for a token with no CoinGecko coin page (poolsVenueMap).
//   opr node scripts/record-pools-fixture.ts <mint>
// Same query as unlistedReport in src/worker/token.ts. 1 call.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { poolsPath, poolsWithNames } from "../src/lib/coingecko/pools.ts";

const mint = process.argv[2];
if (!mint) throw new Error("usage: record-pools-fixture.ts <mint>");
const dir = join(import.meta.dirname, "..", "fixtures", "coingecko", "pools");
await mkdir(dir, { recursive: true });
const body = await cgGet(process.env.CG_API_KEY ?? "", poolsPath(mint), poolsWithNames());
await writeFile(join(dir, `${mint}.json`), JSON.stringify(body, null, 1) + "\n");
await writeFile(
  join(dir, `${mint}.meta.json`),
  JSON.stringify({ recorded_at: new Date().toISOString(), endpoint: poolsPath(mint), params: Object.fromEntries(poolsWithNames()) }, null, 2) + "\n",
);
console.log(`recorded ${mint}`);
