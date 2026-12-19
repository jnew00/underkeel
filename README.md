<p align="center"><img src="public/logo.svg" alt="Underkeel" width="140"></p>

# Underkeel

Exit liquidity for what you hold.

Underkeel shows how much of a Solana token can be sold within 2% of the price, how long a position takes to sell at 10% of a day's trading, and what is left if the venue a holder relies on most goes away. Paste a wallet and every holding is set against the depth of its Solana pools and quoted on Jupiter for what it would return now.

Live: https://underkeel.inceptyon.io (no login)

Demo video (2:30): https://youtu.be/af8SiGzvNiQ

Entry for the Trading & Financial Markets track of the Long Tail hackathon (CoinGecko API × Superteam). All code in this repository was written for the hackathon, starting 1 Dec 2026.

Data by Coingecko API.

## Pages

- **Home:** a wallet box, token search, and the latest leaderboard run as a scatter of market cap against sell depth for the 100 largest Solana tokens with any.
- **Token** (`/token/kamino`): sell depth within 2% of the price on every venue (exchanges grouped, Solana pools one by one), the sale you plan against it by three routes, a Jupiter quote for that sale, knock-out of any venue, 14 days of hourly depth for the 50 watchlist tokens, and the Jupiter checks of the top pools. Every state is in the URL and has a share card.
- **Wallet** (`/wallet/<address>`, or connect a wallet): SPL holdings worth $1 or more, each against the depth of its Solana pools, the days it takes to sell, and a Jupiter quote for the whole balance. With your own wallet connected, each row can be sold to USDC through Jupiter.
- **Leaderboard** (`/leaderboard`): the 100 largest Solana tokens with depth, ranked by depth against market cap.
- **Method** (`/method`): the method in plain words, worked through on live data for any token.
- **For agents** (`/mcp`): an MCP server with two tools, `stress_token` and `stress_wallet`. See [Use it from an agent](#use-it-from-an-agent).

| Home | Token |
| --- | --- |
| ![Home: the 100 largest Solana tokens, market cap against sell depth](docs/screenshots/home.png) | ![Token page for Kamino: depth within 2%, a $10K sale against it, and the venue strip](docs/screenshots/token.png) |
| **Wallet** | **Leaderboard** |
| ![Wallet: each holding against its pool depth, with a Jupiter quote](docs/screenshots/wallet.png) | ![Leaderboard: least sell depth for the market cap first](docs/screenshots/leaderboard.png) |

## Use it from an agent

The live app is also an MCP server, at `https://underkeel.inceptyon.io/mcp` (Streamable HTTP, no login, no key). In Claude Code:

```bash
claude mcp add --transport http underkeel https://underkeel.inceptyon.io/mcp
```

Any other MCP client that takes a remote server URL works the same way. Then ask, for example:

- "Can I sell $1M of RAY within 2% of the price, and how many days would it take?"
- "Stress JUP: what is left without Binance, and can I sell $50K?"
- "How much of WIF is left if Orca goes down?" (a DEX name takes out all its pools)
- "Could I sell $250K of JTO if every exchange froze withdrawals?"
- "Which is easier to exit, $100K of JUP or $100K of PYTH?" (the agent calls the tool once for each)
- "Roughly what is the largest KMNO sale its Solana pools take within 2%?"
- "Stress `<mint>` with a $5K sale" (a token with no CoinGecko coin page is read from its Solana pools)
- "Check the exit risk of wallet `<address>`: which holdings could I not sell within 2%?"
- "In wallet `<address>`, which holding depends most on a single pool?"

It has two tools. `stress_token` stresses one token:

| Argument | What it takes |
| --- | --- |
| `token` | A CoinGecko coin ID, a ticker, a name or a Solana mint (`kamino`, `JUP`, `Bonk`) |
| `failed_venue` | Optional: the venue that goes away: an exchange or a pool from the venue list, a DEX (`orca` takes out all its pools), or `largest`, `all_exchanges`, `all_pools`. Left out, nothing is removed and the result still gives the depth left without the largest venue |
| `sell_usd` | Optional: a sale in dollars to set against the depth left |

It returns the token page's figures on counted depth: the total and its split between pools and exchanges, the venues holding it, the dependence score, the depth left without the failed venue, and the sale against it in share of depth and days at 10% of a day's trading, with a link to the same state on the page.

`stress_wallet` takes a Solana `address` and returns the wallet page's figures: each SPL holding worth $1 or more against the depth of its token's Solana pools (position ÷ depth, the same without the largest pool, days to sell at 10% of the pools' trading), with exchange depth beside it, ranked least room to exit first, and a link to each token page set to that position.

Neither tool makes a Jupiter quote; the pages do, for a sale and for each holding. Calls count against the same per-address limits as the pages: 30 token lookups and 3 wallets a minute. Locally, with `npm run dev` up, the server is at `http://localhost:5173/mcp`.

## Run it locally

To review it, nothing needs installing: the live app and the MCP server above run on the same code. To run your own copy you need Node 22.18 or later and a CoinGecko API key on a paid plan. The client calls `pro-api.coingecko.com`, so a free Demo key is refused; the wallet balances endpoint needs Analyst or above.

```bash
git clone https://github.com/jnew00/underkeel.git
cd underkeel
npm install
npm run db:migrate:local                 # creates the local D1 database under .cloudflare/state
CG_API_KEY=<your key> npm run dev        # then open http://localhost:5173/token/kamino
```

The key is read from the process environment and stays in the Worker; the browser never sees it. If you would rather not pass it on each run, put `CG_API_KEY=<your key>` in a `.dev.vars` file at the root (gitignored; see `.env.example`).

Tests need no key and make no network calls; they run on recorded API responses in `fixtures/`:

```bash
npm test
npm run typecheck
```

The hourly snapshots, the Jupiter pool checks and the daily leaderboard are cron jobs. To run one locally while `npm run dev` is up:

```bash
curl "http://localhost:5173/cdn-cgi/handler/scheduled"                          # one depth snapshot of the 50 watchlist tokens
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=35+*+*+*+*"          # one Jupiter pool check run (3 to 6 minutes)
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=50+3+*+*+*"          # one leaderboard run
```

A fresh copy has an empty database. Token pages, search, the wallet and `/mcp` work at once. Home's scatter and the leaderboard appear after one leaderboard run (about 600 CoinGecko calls the first time, a few minutes); until then the leaderboard page says when the first run is due. Depth history needs a few hourly snapshots, and the pool checks (measured depth) need the Jupiter run.

To deploy your own copy: create a D1 database, put its ID in `cloudflare.config.ts` and the `db:migrate:*` scripts in `package.json`, change or remove the `domains` entry in `cloudflare.config.ts` (a custom domain on a zone you own), then `npx cf auth login`, `npm run db:migrate:remote`, `npx wrangler secret put CG_API_KEY --name last-venue-standing` and `npm run deploy`. Cron Triggers need the Workers Paid plan.

## How Coingecko API is used

Every figure on screen comes from these endpoints, called from the Worker (`src/lib/coingecko/`, `src/worker/`).

| Endpoint | What it gives | Where |
| --- | --- | --- |
| `/coins/{id}/tickers` with `depth=true` | ±2% depth (`cost_to_move_down_usd`, `cost_to_move_up_usd`), 24h volume, spread and staleness for every exchange and DEX market of a coin | Token page, wallet, snapshots, leaderboard |
| `/onchain/networks/solana/tokens/{mint}/pools` | Each Solana pool's address, DEX, pair, `reserve_in_usd` and 24h volume. DEX tickers carry no pool address, so each is matched to its pool here | Token page, wallet; the whole venue map for tokens with no coin page |
| `/onchain/wallets/{address}/balances` | A wallet's token balances with USD value and CoinGecko coin ID | Wallet page |
| `/onchain/networks/solana/tokens/{mint}/info` | Name and coin ID of a mint that is not in the coin list | Search |
| `/search` | Coins matching a name or ticker | Search |
| `/coins/list?include_platform=true` | Every coin's Solana mint, copied daily into D1 | Search by mint, coin to mint |
| `/coins/markets` | Solana Ecosystem coins by market cap | Leaderboard universe, watchlist |
| `/coins/{id}` | Platforms and categories, to leave out stablecoins, wrapped, bridged, staked and LP tokens | Leaderboard universe, watchlist |

What the method does with them:

- **Counted depth.** An exchange's book is counted only when it is no larger than that exchange's own 24h volume (`trust_score` was null on all 1,005 recorded tickers, so trading is the test). A Solana pool is counted at what Jupiter quotes show it can absorb where it has been checked, else at an estimate from its reserve. The token page itemises quoted − idle − pool recheck = counted.
- **Knock-out.** Remove any venue, every exchange or every pool, and read what is left and the sale against it.
- **History.** An hourly cron stores each watchlist token's depth per venue in D1. The token page names the hours depth fell by half or more and the venue that lost most; the leaderboard shows each token's 7-day low.

The details, with the evidence for each rule, are on `/method` and in `docs/PRD.md`.

## How Solana is used

- **Solana pools are the depth a wallet can reach.** Whether a sale fits is judged on the token's Solana pools, since a wallet sells there. Exchange depth is shown beside it for holders with an account.
- **Jupiter quotes measure the pools.** A cron quotes the top three pools of each token through Jupiter (`/swap/v1/quote`, routed through that pool alone) and finds the sale that moves the price 2%. Where that differs from CoinGecko's figure by more than 25%, both are shown, and the measured figure is the one counted.
- **Jupiter quotes the sale.** The token page quotes the sale you set, and the wallet quotes every holding's whole balance to USDC, from the browser. That is the only price figure shown, and it is a quote.
- **Wallets.** Paste any Solana address, or connect a wallet through the Wallet Standard (`src/web/wallets.ts`). Connecting reads the address only and asks for no signature. Each holding links to a Jupiter swap for that token.
- **Selling from the wallet page.** With the page's own wallet connected, Sell on a row asks Jupiter's Swap API (`/swap/v2/order`) for a transaction that sells the holding to USDC. The page checks it before the wallet sees it: the mints and amount asked, and the holder as its only signer and fee payer (`checkOrder` in `src/lib/jupiter.ts`, `decodeTx` in `src/lib/solanaTx.ts`). It shows what the sale returns, the least it returns if it lands, and the fees; the wallet signs; Jupiter lands it (`/swap/v2/execute`) and the row shows the transaction. Underkeel holds no keys and adds no fee. The wallet's signature is checked against the holder's key before anything is sent. A wallet may add its own checks before signing (Phantom adds Lighthouse assertions and compute budget instructions); the page accepts only those additions, with no higher priority fee and every reviewed instruction unchanged (`walletChange`, `src/lib/solanaTx.ts`), names anything else the wallet changed and sends nothing, and if Jupiter will not take the changed transaction, sends it to a Solana node itself. One sale runs at a time across tabs, the signed transaction is kept in the browser before it is sent, and a sale whose result is unclear stays pending, with no new order for that holding, until the chain says it landed, failed or can no longer land (`GET /api/tx/:signature`, from a free public RPC).
- **Any mint.** A token with no CoinGecko coin page (most memecoins) is read from its Solana pools against SOL, USDC or USDT.

## Choices we checked

- **Pools against other tokens.** For a token with a CoinGecko coin page, depth counts every Solana pool CoinGecko lists, including pools against tokens other than SOL, USDC or USDT, where a sale pays out that token instead of cash. On 5 Dec we checked all 100 leaderboard tokens: 95.1% of their counted pool depth is in pools against SOL, USDC or USDT (97.0% counting SOL liquid staking tokens such as jitoSOL), and 84 of the 92 tokens with pools have under 10% elsewhere. One token, hastra-auto, has all its pool depth in a pool against another token. Leaving those pools out would change that one row, so the rule stays. A token with no coin page is read from its pools against SOL, USDC or USDT only, since nothing else gives it a price.
- **Venue figures, not only router quotes.** Depth could be measured entirely through Jupiter: quote sales of growing size through every route and find where the price falls 2%. That gives one figure for all Solana pools together, but it cannot say which venue a token depends on, and it cannot see exchanges, which hold 98% of counted depth on the leaderboard. Underkeel keeps CoinGecko's ±2% depth per venue, which the knock-out and the dependence score need, and uses Jupiter where a quote answers better. A cron measures each token's top three pools through Jupiter about twice a day (on 5 Dec, 81% of leaderboard pool depth by dollars was measured this way). The sale you set, and each wallet holding, is quoted live on Jupiter, and a quote that returns what a 2% move would overrides a pool figure that says the sale does not fit.

## Development

The repo keeps a gitleaks pre-commit hook in `.githooks/`. After cloning, turn it on once:

```bash
git config core.hooksPath .githooks
```

## Layout

One Cloudflare Worker: Hono serves `/api/*` and the React SPA is served as static assets. D1 (via Drizzle) stores snapshots, pool checks, the leaderboard and the coin list. The method is pure functions in `src/lib/method/`, shared by the Worker and the browser and tested on fixtures. `AGENTS.md` has the full layout and the method notes.

## License

AGPL-3.0. See `LICENSE`.
