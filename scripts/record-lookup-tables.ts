// Records the address lookup tables of the recorded Jupiter order (fixtures/jupiter/order/) into
// fixtures/solana/lookup-tables.json: the getMultipleAccounts answer, as the Worker's /api/alt
// reads it, for walletChange's test of a message compiled again. No key.
//   node scripts/record-lookup-tables.ts

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rpc, SOLANA_RPC } from "../src/lib/solanaRpc.ts";
import { decodeTx, fromBase64, lookupTableAddresses } from "../src/lib/solanaTx.ts";

const root = join(import.meta.dirname, "..");
const order = JSON.parse(await readFile(join(root, "fixtures", "jupiter", "order", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN.json"), "utf8"));
const addresses = lookupTableAddresses(decodeTx(fromBase64(order.response.transaction)).message);
const answer = await rpc(SOLANA_RPC)("getMultipleAccounts", [addresses, { encoding: "base64", commitment: "confirmed" }]);
await writeFile(join(root, "fixtures", "solana", "lookup-tables.json"), JSON.stringify({ recorded_at: new Date().toISOString(), addresses, answer }, null, 1) + "\n");
console.log(`${addresses.length} tables`);
