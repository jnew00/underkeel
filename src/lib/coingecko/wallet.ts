/** Query for /onchain/wallets/{address}/balances: SPL tokens on Solana worth $1 or more, largest first. */
export const BALANCES_PER_PAGE = 100;
export const walletQuery = (page = 1) =>
  new URLSearchParams({
    networks: "solana",
    token_type: "non_native",
    value_usd_min: "1",
    per_page: String(BALANCES_PER_PAGE),
    page: String(page),
  });
