// Records a real /onchain/wallets/{address}/balances response for the wallet test (R5).
//   opr node scripts/record-wallet-fixture.ts <address>
// Same query as src/worker/wallet.ts. 1 call.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cgGet } from "../src/lib/coingecko/client.ts";
import { walletQuery } from "../src/lib/coingecko/wallet.ts";

const address = process.argv[2];
if (!address) throw new Error("usage: record-wallet-fixture.ts <address>");
const dir = join(import.meta.dirname, "..", "fixtures", "coingecko", "wallet");
await mkdir(dir, { recursive: true });
const body = await cgGet(process.env.CG_API_KEY ?? "", `/onchain/wallets/${address}/balances`, walletQuery());
await writeFile(join(dir, `${address}.json`), JSON.stringify(body, null, 1) + "\n");
await writeFile(
  join(dir, `${address}.meta.json`),
  JSON.stringify({ recorded_at: new Date().toISOString(), endpoint: `/onchain/wallets/${address}/balances`, params: Object.fromEntries(walletQuery()) }, null, 2) + "\n",
);
console.log(`recorded ${address}`);
