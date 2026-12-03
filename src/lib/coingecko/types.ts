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
