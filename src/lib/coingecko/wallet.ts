/** Query for /onchain/wallets/{address}/balances: SPL tokens on Solana worth $1 or more, largest first. */
export const walletQuery = () =>
  new URLSearchParams({ networks: "solana", token_type: "non_native", value_usd_min: "1", per_page: "100" });
