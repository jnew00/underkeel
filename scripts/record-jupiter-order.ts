// Records one Jupiter /order answer into fixtures/jupiter/order/<mint>.json, for the sale's
// checks (checkOrder, decodeTx). No key; the transaction is unsigned and can only be signed by
// the taker's wallet.
//   node scripts/record-jupiter-order.ts [mint] [amountRaw] [taker]
// Defaults: 1 JUP, with the wallet fixture's address (an exchange hot wallet) as the taker.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchOrder, orderUrl, USDC_MINT } from "../src/lib/jupiter.ts";

const [mint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", amountRaw = "1000000", taker = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"] =
  process.argv.slice(2);
const dir = join(import.meta.dirname, "..", "fixtures", "jupiter", "order");
await mkdir(dir, { recursive: true });
const asked = { inputMint: mint, outputMint: USDC_MINT, amountRaw, taker };
const response = await fetchOrder(orderUrl(mint, USDC_MINT, amountRaw, taker));
await writeFile(join(dir, `${mint}.json`), JSON.stringify({ recorded_at: new Date().toISOString(), asked, response }, null, 1) + "\n");
const r = response as { outAmount?: string; router?: string; errorCode?: number };
console.log(`${mint.slice(0, 6)}: ${r.router ?? "?"} out ${r.outAmount ?? "-"}${r.errorCode !== undefined ? ` errorCode ${r.errorCode}` : ""}`);
