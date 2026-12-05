import type { Ticker, TickersPage } from "./types.ts";

export const TICKERS_PER_PAGE = 100;
// Highest probe count was 172 tickers (2 pages). 10 pages leaves room without
// letting a bad response loop forever.
export const MAX_TICKER_PAGES = 10;

export type FetchTickersPage = (coinId: string, page: number) => Promise<TickersPage>;

export interface AllTickers {
  coinId: string;
  name: string;
  tickers: Ticker[];
  pagesRead: number;
  hitPageCap: boolean;
}

/** Reads every page of /coins/{id}/tickers, up to `maxPages`. A page shorter than 100 is the last one. */
export async function fetchAllTickers(
  coinId: string,
  fetchPage: FetchTickersPage,
  maxPages = MAX_TICKER_PAGES,
): Promise<AllTickers> {
  const tickers: Ticker[] = [];
  let name = "";
  let page = 1;
  for (; page <= maxPages; page++) {
    const body = await fetchPage(coinId, page);
    if (page === 1) name = body.name;
    tickers.push(...body.tickers);
    if (body.tickers.length < TICKERS_PER_PAGE) {
      return { coinId, name, tickers, pagesRead: page, hitPageCap: false };
    }
  }
  return { coinId, name, tickers, pagesRead: maxPages, hitPageCap: true };
}

export const tickersQuery = (page: number) =>
  new URLSearchParams({ depth: "true", order: "volume_desc", page: String(page) });
