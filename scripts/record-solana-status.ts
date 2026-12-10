// Records Solana RPC answers for the sale's status check (txStatus) into fixtures/solana/:
// the finalized epoch info (slot and block height), and the statuses of a landed and a failed transaction of the wallet fixture's
// address and of a signature that is not on chain. No key.
//   node scripts/record-solana-status.ts

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rpc } from "../src/lib/solanaRpc.ts";

// Solana's own public endpoint, which keeps the full history: the failed transaction is days old.
const call = rpc("https://api.mainnet-beta.solana.com");
const address = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const recent = (await call("getSignaturesForAddress", [address, { limit: 200 }])) as { signature: string; err: unknown }[];
const landed = recent.find((s) => s.err === null)!.signature;
const failed = recent.find((s) => s.err !== null)?.signature;
const absent = "1".repeat(64);
const signatures = [landed, ...(failed ? [failed] : []), absent];
const epoch = (await call("getEpochInfo", [{ commitment: "finalized" }])) as { absoluteSlot: number; blockHeight: number };
const statuses = [];
for (const sig of signatures) {
  const config = { searchTransactionHistory: true, commitment: "finalized", minContextSlot: epoch.absoluteSlot };
  statuses.push({ signature: sig, result: await call("getSignatureStatuses", [[sig], config]) });
}
await writeFile(
  join(import.meta.dirname, "..", "fixtures", "solana", "status.json"),
  JSON.stringify({ recorded_at: new Date().toISOString(), epoch, statuses }, null, 1) + "\n",
);
console.log(`height ${epoch.blockHeight}; landed ${landed.slice(0, 8)}; failed ${failed?.slice(0, 8) ?? "none in the last 200"}`);
