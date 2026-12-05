// Shapes from the CoinGecko Pro API docs for GET /coins/{id}/tickers
// (https://docs.coingecko.com/reference/coins-id-tickers), checked 3 Dec 2026.
// cost_to_move_* are only present with depth=true and are not in the schema's
// required list, so they can be missing.

export interface TickerMarket {
  name: string;
  identifier: string;
  has_trading_incentive: boolean;
  logo?: string;
}

export interface Ticker {
  base: string;
  target: string;
  market: TickerMarket;
  last: number;
  volume: number;
  cost_to_move_up_usd?: number | null;
  cost_to_move_down_usd?: number | null;
  converted_last: { btc?: number; eth?: number; usd?: number };
  converted_volume: { btc?: number; eth?: number; usd?: number };
  trust_score: string | null;
  bid_ask_spread_percentage: number | null;
  timestamp: string;
  last_traded_at: string;
  last_fetch_at: string;
  is_anomaly: boolean;
  is_stale: boolean;
  trade_url: string | null;
  token_info_url: string | null;
  coin_id: string;
  target_coin_id?: string;
  coin_mcap_usd?: number;
}

export interface TickersPage {
  name: string;
  tickers: Ticker[];
}

// GET /search (https://docs.coingecko.com/reference/search-data), checked 3 Dec 2026.
// Coins come back ordered by market cap; other groups (exchanges, nfts, ...) are unused.
export interface SearchCoin {
  id: string;
  name: string;
  api_symbol: string;
  symbol: string;
  market_cap_rank: number | null;
  thumb: string;
  large: string;
}
export interface SearchResponse {
  coins: SearchCoin[];
}

// GET /coins/list?include_platform=true (https://docs.coingecko.com/reference/coins-list).
export interface CoinListEntry {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string | null>;
}

// GET /onchain/networks/{network}/tokens/{address}/info (https://docs.coingecko.com/reference/token-info-contract-address).
export interface TokenInfo {
  data: { id: string; attributes: { address: string; name: string; symbol: string; coingecko_coin_id: string | null } };
}

// GET /onchain/wallets/{address}/balances (https://docs.coingecko.com/reference/wallet-token-balances),
// Analyst plan and up; Solana since 1 Dec 2026. Numbers come back as strings.
export interface WalletBalance {
  network: string;
  address: string;
  token_type: string;
  name: string;
  symbol: string;
  decimals: number;
  coingecko_coin_id: string | null;
  balance_raw: string;
  balance: string | null;
  price_usd: string | null;
  value_usd: string | null;
  total_reserve_in_usd: string | null;
}
export interface WalletBalances {
  data: { attributes: { wallet_address: string; total_value_usd: string; total_holdings: number; balances: WalletBalance[] } };
}

// GET /onchain/networks/{network}/tokens/{token_address}/pools
// (https://docs.coingecko.com/reference/top-pools-contract-address), first page (20 pools).
export interface OnchainPool {
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    volume_usd?: { h24: string | null };
  };
  relationships: {
    base_token: { data: { id: string } };
    quote_token: { data: { id: string } };
    dex: { data: { id: string } };
  };
}
/** With `include=base_token,quote_token,dex`: tokens carry address, symbol and decimals; a DEX carries its name. */
export interface PoolsIncluded {
  id: string;
  type: string;
  attributes: { name: string; address?: string; symbol?: string; decimals?: number; coingecko_coin_id?: string | null };
}
export interface PoolsResponse {
  data: OnchainPool[];
  included?: PoolsIncluded[];
}
