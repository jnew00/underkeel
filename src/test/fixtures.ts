// Loads the recorded CoinGecko responses in fixtures/ (see scripts/record-fixtures.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAllTickers, type AllTickers } from "../lib/coingecko/tickers.ts";
import type { TickersPage } from "../lib/coingecko/types.ts";

const ROOT = join(import.meta.dirname, "..", "..", "fixtures", "coingecko", "tickers");

export const FIXTURE_COINS = readdirSync(ROOT).sort();

export function fixturePage(coin: string, page: number): TickersPage {
  return JSON.parse(readFileSync(join(ROOT, coin, `page-${page}.json`), "utf8"));
}

export function fixtureMeta(coin: string): { pages_read: number; tickers: number; recorded_at: string } {
  return JSON.parse(readFileSync(join(ROOT, coin, "meta.json"), "utf8"));
}

export function loadFixture(coin: string): Promise<AllTickers> {
  return fetchAllTickers(coin, async (id, page) => fixturePage(id, page));
}
