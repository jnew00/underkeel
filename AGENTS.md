# Soundings

The public name since 5 Dec, with the line "exit liquidity for what you hold". The repo, Worker, D1 database and package keep the first name, last-venue-standing. Shows how much of a Solana token a holder can sell within 2% of the price, how long a position takes to exit, and what is left if its biggest venue goes away. Entry for the Trading & Financial Markets track of the Long Tail hackathon (CoinGecko API × Superteam). Submit 14 Dec 2026; hard deadline 15 Dec 2026 23:59 UTC. `docs/PRD.md` is the source of truth for scope and method.

## Rules

- All code is new work for this hackathon, from 1 Dec 2026. Do not copy any CoinGecko Builder Kit recipe.
- The CoinGecko key lives in 1Password (vault Dev). `env.op` holds the `op://` reference and is committed; run anything that needs the key with `opr <command>`, which puts `CG_API_KEY` in that command's environment only. Never print it, log it, write it to a file or commit it. No `.env` files. A leaked key disqualifies the entry.
- Every number shown must come from real API data. Tests run on recorded responses in `fixtures/`; never invent sample data.
- Show "Data by Coingecko API" wherever data appears (`src/components/Attribution.tsx`).
- Confirm endpoint paths and fields with the `coingecko-docs` MCP server before coding against them.
- Keep scope to P0. Ask before adding a dependency P0 does not need.
- The API key is server-side only: CoinGecko is called from the Worker (`src/worker/`) and scripts, never from the browser. In production it is a Worker secret.

## Commands

```bash
opr npm run dev               # http://localhost:5173/token/kamino (Vite + Worker in workerd)
npm test                      # Vitest on fixtures, offline, no key needed
npm run typecheck             # wrangler types, then tsc -b over web, worker and node projects
npm run deploy                # vite build && wrangler deploy (Workers Paid account)
op read "op://Dev/5nxfauanevqgm47tkivs6jxcvi/credential" | npx wrangler secret put CG_API_KEY  # once, before first deploy
npm run db:generate           # schema change -> new SQL migration in drizzle/
npm run db:migrate:local      # apply migrations to local D1 (.wrangler/state); db:migrate:remote for production
curl "http://localhost:5173/cdn-cgi/handler/scheduled"  # run one snapshot locally (~109 calls)
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=35+*+*+*+*"  # run one Jupiter cross-check locally (~24 calls, 3-6 min)
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=50+3+*+*+*"  # build one leaderboard locally (~250 calls; ~600 the first time)
opr npm run watchlist         # re-pick src/worker/watchlist.json (~260 calls)
npx wrangler d1 execute DB --remote --command "SELECT datetime(taken_at/1000,'unixepoch') t, tokens_ok, failed FROM snapshot_runs ORDER BY taken_at DESC LIMIT 30"  # R8 gap check
opr npm run record:fixtures   # re-record fixtures/coingecko/tickers/* (~15 calls); `-- --pools-only <coin ids>` re-records only pools.json
npm run record:history -- kamino bc-token  # copy real snapshot rows from the production D1 into fixtures/d1/history/ (no API calls)
opr npm run record:jupiter    # record Jupiter quotes for 2 pools each of kamino, dogwifcoin, meteora into fixtures/jupiter/ (3 calls)
opr npm run record:search     # re-record fixtures/coingecko/search/* for the 20 seed tokens (~61 calls)
opr npm run record:wallet -- <address>  # record a wallet's balances into fixtures/coingecko/wallet/ (1 call)
opr npm run record:pools -- <mint>  # record a no-coin-page token's pools, with names, into fixtures/coingecko/pools/ (1 call)
python3 scripts/hand-check.py  # R3/R4 hand calculation for 5 fixture tokens, apart from the TypeScript; pinned in handcheck.test.ts
opr python3 lvs_trust_probe.py  # venue trust probe -> lvs_trust_results.json (~40 calls)
opr sh -c 'git grep -qF "$CG_API_KEY" && echo LEAK || echo clean'  # before every commit
```

Call budget: under 150,000 calls/month for this project (the key's 500k/month and 500/minute are shared with another entry). Hourly snapshots use about 109 calls a run (ticker pages plus one pools call per token), 78k a month. The cross-check uses about 24 a run, 18k a month. The daily leaderboard uses about 250 a run, 8k a month (more on the first run and when cached coin details expire after 30 days). Search costs 1 call per query, plus 1 a day for the coin list. A share card costs what a token page view does (the same 60 s report). A wallet view costs 1 call plus the ticker pages of up to 20 holdings (about 30 calls cold; stablecoins hit the 10-page cap) and 1 pools call for each of up to 20 holdings with no coin page, shared with the 60 s token cache. Sell-now quotes are Jupiter calls from the browser.

## Method notes not in the PRD

- `trust_score` is null on every ticker (1,005 of 1,005 recorded), so an exchange is tested only by its own trading: it is active, and counted, when its sell depth is no larger than its 24h volume, and idle otherwise ("days of trading" = depth ÷ volume; `src/lib/method/turnover.ts` has the evidence). Solana pools are never idle.
- DEX tickers return base/target addresses uppercased; Solana DEX tickers are recognised by uppercased-base58 shape. They carry no pool address, so each is matched to `/onchain/networks/solana/tokens/{mint}/pools` (page 1, 20 pools) on the same DEX (`raydium2` is `raydium` onchain) by pair, reserve within 10% of depth ÷ 0.02, and volume (`src/lib/method/pools.ts`). Each Solana DEX ticker is its own venue (`solana_pool`), keyed by pool address when matched, else `identifier:base/target` and flagged "pool not identified". Matched pools cover 92-100% of DEX depth on the fixture coins.
- When the coin is the quote asset of a pair, its sell depth is `cost_to_move_up_usd`.
- Leaderboard (R9, `src/worker/leaderboard.ts`, daily 03:50 UTC): the watchlist's universe rule (`src/lib/universe.ts`) down the market cap list until 100 coins have ±2% depth on at least one venue; single-venue coins stay in (they are the most dependent). Ranked in the browser by score, then total depth (single-venue coins tie at 100), then market cap; scored with the Jupiter checks of the time. Each coin's rule verdict is cached in `coin_class` for 30 days. A 429 that outlasts the client's retries, or a run past 12 minutes (Cron Triggers stop at 15), throws and keeps the last leaderboard; coins skipped for other CoinGecko errors are counted above the table.
- Watchlist rule (`scripts/pick-watchlist.ts`): Solana Ecosystem coins by market cap whose home platform is Solana, excluding stablecoins and USD tokens, staking and LP tokens, bridged, wrapped and tokenized assets, and anything with depth on fewer than two venues. `watchlist.json` lists every skipped coin and why.
- Seed tokens (R1, R7) are the first 20 of `watchlist.json`, frozen in `fixtures/coingecko/search/seeds.json`.
- Search opens a token directly when the query is a mint or equals a coin's ticker or name (case ignored); among several, the largest market cap wins (`/search` order). Otherwise it lists the Solana matches.
- Wallet view (R5): `/onchain/wallets/{address}/balances` (Analyst plan; Solana since 1 Dec 2026), SPL tokens worth $1 or more; SOL itself is left out. Balances are read largest first, up to 3 pages, until 20 holdings have a CoinGecko coin; those are ranked by position value ÷ depth left after losing the top venue, the rest listed as not ranked, and any holdings past the pages read are counted. Each row links to the token page with the position as `?sell=` (PRD wallet page). Wallet connect speaks the Wallet Standard events directly (`src/web/wallets.ts`), no wallet-adapter dependency.
- Snapshots store raw per-venue figures (`method = reported`); idle and pool depth are recomputed when read, so changing the rule does not invalidate history.
- Depth history (R12, `src/lib/method/history.ts`): the last 14 days of a watchlist coin's snapshots, each hour scored as the token page scores now (idle test on that hour's depth and volume; pools measured with a converged check from the 48 h before that hour, else the constant-product estimate). Runs before 01:05 UTC on 4 Dec stored one row per DEX (`venues.type = solana_dex`) and are left out. A venue is "gone" when it held 1% or more of quoted depth and is missing from the next two snapshots read; a run where the coin failed is a gap, not an absence. A pool is not counted gone when a pool key new that hour holds half its depth or more: a failed pools lookup re-keys every pool to `identifier:base/target`. The chart draws the knocked-out venues (or, with none, the largest) as land above the depth left; the note gives the thinnest hour (lowest total in the view) against the latest.
- CoinGecko's Solana DEX ticker depth is exactly 2% of the pool's `reserve_in_usd`, for every pool type. The constant-product ±2% depth is 0.51% of reserve, so it overstates those pools about 4×.
- Jupiter cross-check (R7, `src/lib/method/crosscheck.ts`): V1 `/swap/v1/quote` keyless (0.5 RPS, calls spaced 2.1 s) with `onlyDirectRoutes` and `dexes` set to the pool's DEX labels (`JUPITER_LABELS`). A $20 sale gives the reference rate; the search finds the sale size whose average rate is 1 − √0.98 below it (the size that moves a constant-product pool 2%), ±5%, at most 7 quotes. A quote not routed 100% through the pool is `other_route`; 7 quotes without one within tolerance is `unconverged` and gives no figure. Both figures are shown when more than 25% apart. First runs: Jupiter depth 1.3-3.9× below CoinGecko's on most pools, higher on some concentrated-liquidity pools.
- Counted depth (4 Dec 2026, replaces trusted depth; `countedDepth` in `src/lib/method/pools.ts`, `venuesInView`): every Solana pool, at CoinGecko's current figure × the Jupiter ÷ CoinGecko ratio of a converged check from the last 48 h ("measured"), else 0.51% of reserve, or depth × 0.254 when unmatched ("estimated"); plus active exchanges as listed. Idle is decided on quoted figures. The estimate understates concentrated-liquidity pools: the three KMNO Whirlpools measured 2-8× it. Views are `counted` (default) and `quoted` (`?view=quoted`); the token page's headline is always on counted depth and itemises quoted − idle − pool recheck = counted (`headline.ts` `parts`).
- Exit plan (R3, `ExitPlan.tsx`, `src/lib/method/exit.ts`): one sale (`?sell=`, default $100k, $1k for a token with no coin page; set by a log slider from $1 to $10M or typed, and held in `TokenPage` state while dragging so the URL changes once, on release) by three routes: all depth in the view, Solana pools alone, and the depth left without the knocked-out venues (or the largest). Each route gives `saleRatio` (sale ÷ depth) and `daysToExit` (sale ÷ 10% of the route's 24h volume). No price-impact estimate. The wallet rows carry the same two figures for each holding, and their links add `?held=`, which the slider marks beside the depth.
- Token page layout (5 Dec): `HeadlineAnswer` ("The token") and `ExitPlan` ("Your sale") sit side by side in `.cockpit` when the sheet is 860px or wider (container query), stacked otherwise, the sale first with `?held=`. The venue table, history and pool checks are closed `<details>`. The sale is no longer drawn under the strip.
- Sale quote (5 Dec, `useSaleQuote` in `src/web/sellNow.ts`): the exit plan quotes the sale on Jupiter from the browser. Reference: buy $20 of the token, quote selling it back (units per dollar at a small sale's rate, kept 5 min per mint; needs no CoinGecko price or decimals); then one quote for the sale. `TokenReport.mint` carries the mint. Calls from the page are spaced 2.1 s. Jupiter returns no route for sizes well past a token's pool liquidity (KMNO at $100K); the page says so and gives no figure.
- Sell now (5 Dec, `src/web/sellNow.ts`, `sellQuote` in `src/lib/jupiter.ts`): the wallet page quotes each holding's whole balance to USDC on Jupiter, from the browser, one call every 2.1 s (keyless limit; `NO_ROUTES_FOUND` comes back as 400). It is the only price figure shown and is a quote, not an estimate. More than 25% under the holding's value is marked.
- Tokens with no CoinGecko coin page (5 Dec, `poolsVenueMap` in `src/lib/method/venues.ts`, `unlistedReport` in `src/worker/token.ts`): `/api/token/{mint}` and the wallet build the venue map from the pools endpoint alone with `include=base_token,quote_token,dex` (names and symbols come from `included`). Only pools against SOL, USDC or USDT with a reserve are kept; quoted depth is 2% of reserve, counted the 0.51% estimate. `VenueMap.unlisted` marks these; they have no history, share card or Jupiter check. A mint that is a listed coin redirects to its coin ID.
- Leaderboard ranking (5 Dec): default is `rankByExit` (counted depth ÷ market cap, least first); `?sort=dependence` is the old order. `LeaderView.estimatedShare` (runs from 5 Dec) marks rows whose depth is mostly pool estimates.
- Home (5 Dec): wallet box first, token search second, and the latest leaderboard run in bands of counted depth (how many of the 100 have under $10K). The framing and its figures are in the PRD ("Why the framing changed again").
- Leaderboard runs stored before 5 Dec use `trusted`/`reported` view keys; `renamedViews` in `src/worker/leaderboard.ts` maps them. Remove it after the 5 Dec 03:50 run.

## P0 requirements

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| R1 | Token search by name, ticker or Solana mint, resolved to a CoinGecko coin ID | All 20 seed tokens resolve from each of the three inputs |
| R2 | Venue map: every venue with ±2% sell depth, share, spread, volume share, data flags. Exchanges grouped; Solana pools individually. Quoted and counted totals, the difference itemised | Row depths sum to the displayed total. Stale and anomalous tickers excluded from the total and listed separately |
| R3 | Knock-out and exit plan: remove venues by click or preset (largest, all exchanges, all Solana pools). Depth left, % lost, and a sale by three routes as a share of depth and days at 10% of trading | Matches a hand calculation for 5 tokens. URL encodes the knocked-out venues and the sale |
| R4 | Dependence score 0-100 with label, on counted depth by default | Method-page formula reproduces the score for 5 tokens |
| R5 | Wallet view: paste or connect a Solana wallet; holdings ranked by single-venue dependence and position ÷ surviving depth | A 10-token test wallet renders in under 10 s |
| R6 | Method page, and "Data by Coingecko API" wherever data appears | Attribution visible on token, wallet and leaderboard views |
| R7 | Pool-depth cross-check against Jupiter quotes for each token's top pools; both shown when >25% apart | Runs for the 20 seed tokens |
| R8 | Snapshot job: per-venue depth saved hourly for a 50-token watchlist from day 1 | 24 h of snapshots with no gap over 2 h |

## Layout

One Cloudflare Worker: Hono serves `/api/*` and static assets serve the React SPA (Vite + `@cloudflare/vite-plugin`, config in `wrangler.jsonc`).

- `src/worker/`: Hono app. `GET /api/token/:id` returns the venue map; `GET /api/wallet/:address` returns ranked holdings with their venue maps (`wallet.ts`, R5); `GET /api/search?q=` resolves a name, ticker or mint (`search.ts`, R1) using `coin_mints`, a D1 copy of every CoinGecko coin with a Solana address that the cron replaces daily (and search fills if empty); `token.ts` keeps reports 60 s per isolate (the Cache API does nothing on `*.workers.dev`). `snapshot.ts` is the hourly cron (R8, :05) over `watchlist.json`, writing to D1 one token per batch. `card.ts` renders the share card (R11): `GET /api/card/:id?view=&ko=` is a 1200×630 PNG of the token page's state (with nothing knocked out, the largest venue is), drawn with `@cf-wasm/og` (satori + resvg) in fonts from `public/fonts/card/` (woff; satori reads no woff2), 10 min per isolate. `/token/*` runs the Worker first, which adds the Open Graph tags pointing at the card to `index.html` (names from `coin_mints`, no CoinGecko call). `history.ts` serves `GET /api/history/:id` (R12, watchlist coins only, 5 min per isolate). `leaderboard.ts` is the daily 03:50 cron (R9) and `GET /api/leaderboard` (latest run, 5 min per isolate). `crosscheck.ts` is the :35 cron (R7): 8 tokens a run, round robin over the seeds and then the coins of the latest leaderboard run (about 105, so each about every 13 hours), top 3 matched pools each, into `pool_checks` (keyed by coin, pool and time), saved per token. The token and wallet routes return the last 48 h of checks; each pool counts its latest converged one, so a later failed attempt does not hide it.
- `src/web/`: React SPA. `MethodPage.tsx` (`/method`, R6) explains the method and works it through on live data for any `?token=`. `router.tsx` is a small History API router; all view state (`?view=`, `?ko=`) lives in the URL. Views, scores and knock-outs are computed in the browser from the venue map.
- `src/lib/coingecko/`: API client (rate-limited, key passed in), ticker paging, response types. Never imported by `src/web/`.
- `src/lib/method/`: pure functions for the method (classify, venues, turnover, pools, dependence, knock-out, headline, history) with tests beside them. Shared by Worker and browser.
- `src/lib/api.ts`: the API response types. `src/lib/search.ts`: search ranking and mint helpers.
- `src/db/schema.ts`: Drizzle tables on Cloudflare D1 (binding `DB`); migrations in `drizzle/`. Local dev gets its own D1 under `.wrangler/state`, so no database setup or connection string is needed.
- `src/lib/jupiter.ts`: Jupiter quote client and DEX label map. The pool-check quoter is for the Worker and scripts; `sellQuote` is also called from the browser.
- `scripts/record-fixtures.ts`, `scripts/record-search-fixtures.ts`, `scripts/record-wallet-fixture.ts`, `scripts/record-jupiter-fixtures.ts`: record real responses into `fixtures/`. The wallet fixture is an exchange hot wallet (the largest labelled holder of KMNO, JTO, ORCA and MET). `scripts/pick-watchlist.ts`: picks the 50-token watchlist.
- `worker-configuration.d.ts` is generated by `wrangler types` and gitignored.
