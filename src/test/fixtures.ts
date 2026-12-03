// Loads the recorded CoinGecko responses in fixtures/ (see scripts/record-fixtures.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAllTickers, type AllTickers } from "../lib/coingecko/tickers.ts";
import type { CoinListEntry, SearchResponse, TickersPage, TokenInfo, WalletBalances } from "../lib/coingecko/types.ts";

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

// Search fixtures (scripts/record-search-fixtures.ts).
const SEARCH = join(import.meta.dirname, "..", "..", "fixtures", "coingecko", "search");
const readSearch = <T>(...path: string[]): T => JSON.parse(readFileSync(join(SEARCH, ...path), "utf8"));

export const SEEDS = readSearch<{ coinId: string; name: string; ticker: string; mint: string }[]>("seeds.json");
export const coinListSolana = () => readSearch<CoinListEntry[]>("coins-list-solana.json");
export const searchResponse = (query: string) =>
  readSearch<SearchResponse>("search", `${encodeURIComponent(query.toLowerCase())}.json`);
export const tokenInfo = (mint: string) => readSearch<TokenInfo>("token-info", `${mint}.json`);

// Wallet fixtures (scripts/record-wallet-fixture.ts).
export const walletBalances = (address: string): WalletBalances =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "coingecko", "wallet", `${address}.json`), "utf8"));
