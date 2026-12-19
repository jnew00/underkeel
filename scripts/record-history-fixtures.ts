// Records real hourly snapshot rows (R8) from the production D1 for the history tests (R12).
//   node scripts/record-history-fixtures.ts kamino bc-token
// Needs wrangler logged in; no CoinGecko key. Writes fixtures/d1/history/<coin>.json.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COIN_ID } from "../src/lib/api.ts";

const OUT = join(import.meta.dirname, "..", "fixtures", "d1", "history");
const query = (sql: string): Record<string, unknown>[] =>
  JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "last-venue-standing", "--remote", "--json", "--command", sql], { encoding: "utf8" }))[0]
    .results;

mkdirSync(OUT, { recursive: true });
const runs = query("SELECT taken_at FROM snapshot_runs ORDER BY taken_at").map((r) => r.taken_at as number);
for (const coin of process.argv.slice(2)) {
  if (!COIN_ID.test(coin)) throw new Error(`not a coin id: ${coin}`);
  const rows = query(
    `SELECT s.taken_at AS takenAt, s.venue_id AS venueId, v.name, v.type, s.sell_depth_usd AS sellDepthUsd, s.volume_usd AS volumeUsd, s.spread_pct AS spreadPct FROM depth_snapshots s JOIN venues v ON v.id = s.venue_id WHERE s.coin_id = '${coin}' ORDER BY s.taken_at`,
  );
  const checks = query(
    `SELECT pool_address AS pool, checked_at, reported_usd AS reportedUsd, jupiter_usd AS jupiterUsd, status FROM pool_checks WHERE coin_id = '${coin}' ORDER BY checked_at DESC`,
  ).map(({ checked_at, ...c }) => ({ ...c, checkedAt: new Date(checked_at as number).toISOString() }));
  writeFileSync(
    join(OUT, `${coin}.json`),
    JSON.stringify({ recorded_at: new Date().toISOString(), runs, rows, checks }, null, 1) + "\n",
  );
  console.log(`${coin}: ${runs.length} runs, ${rows.length} rows, ${checks.length} checks`);
}
