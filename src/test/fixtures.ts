// Loads the recorded CoinGecko responses in fixtures/ (see scripts/record-fixtures.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fetchAllTickers, type AllTickers } from "../lib/coingecko/tickers.ts";
import type { CoinListEntry, PoolsResponse, SearchResponse, TickersPage, TokenInfo, WalletBalances } from "../lib/coingecko/types.ts";
import type { JupiterQuote } from "../lib/jupiter.ts";
import type { PoolCheck, PoolCheckInput } from "../lib/method/crosscheck.ts";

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

// Pools recorded beside each coin's tickers (scripts/record-fixtures.ts).
export const fixturePools = (coin: string): PoolsResponse => JSON.parse(readFileSync(join(ROOT, coin, "pools.json"), "utf8"));

// Jupiter quotes recorded by scripts/record-jupiter-fixtures.ts, one file per pool.
const JUPITER = join(import.meta.dirname, "..", "..", "fixtures", "jupiter");
export interface JupiterFixture {
  recorded_at: string;
  coin: string;
  pool: string;
  input: PoolCheckInput;
  calls: { inputMint: string; outputMint: string; amount: string; dexes: string[]; response: JupiterQuote | null }[];
  result: PoolCheck;
}
export const jupiterFixtures = (): JupiterFixture[] =>
  readdirSync(JUPITER)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(JUPITER, f), "utf8")));

// Pools of a token with no CoinGecko coin page, with tokens and DEX names (scripts/record-pools-fixture.ts).
export const unlistedPools = (mint: string): PoolsResponse =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "coingecko", "pools", `${mint}.json`), "utf8"));
