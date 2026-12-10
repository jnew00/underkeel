# PRD: Underkeel (first named Last Venue Standing, then Soundings)

Updated 5 Dec 2026 · Jason. Reframed on 4 Dec; see "Why the framing changed".

## Summary

Underkeel (public name from 5 Dec; line: "exit liquidity for what you hold") answers one question for someone holding a Solana token: can I sell this, and how long would it take? It counts the sell depth that is really there within 2% of the price, in Solana pools and on exchanges, sets a position against it and against a day's trading, and shows what is left if the venue the holder relies on most goes away. It is the entry for the Trading & Financial Markets track of the Long Tail hackathon, due 15 Dec 2026 at 23:59 UTC, with a target submission of 14 Dec. The repo and working directory are named last-venue-standing.

**The problem.** A token's liquidity is usually quoted as one number, and for smaller tokens that number is mostly not where the trading happens. CoinGecko's ±2% depth for Kamino adds up order books on exchanges that trade a fraction of their book in a day, and reports every Solana pool at 2% of its reserve, about 4× what a constant-product pool holds within 2%. Meanwhile the pools that carry most of the volume hold a sliver of the quoted depth. A holder sizing an exit cannot tell from the quoted number how much they could sell, or on which venue it depends. When that venue delists the token, pauses withdrawals or loses its liquidity providers, they find out how little was anywhere else.

**Who it is for.**

"Whale" is relative to real depth: in the long tail a $10,000 position can be larger than everything within 2% of the price.

1. **Holders of smaller Solana tokens** checking whether they can get out, before buying or before selling. The broadest group; the token and wallet pages serve it.
2. **People paid in or unlocking a token** (contributors, investors on vesting schedules, DAO treasuries) deciding whether to sell at once, in pieces or over the counter. The demo persona.
3. **Token teams and the market makers they pay**: is the depth they pay for real, and where to add liquidity. The venue table's depth share beside volume share serves them.
4. **Risk teams at Solana lending protocols** judging a token as collateral. Liquidations sell through Jupiter, so onchain depth measured through Jupiter is the figure they need.

### Why the framing changed (4 Dec)

The first framing asked what survives if the biggest venue disappears. A debate between Codex and Fable on 4 Dec found it a good interaction and a weak hook:

- **A venue going away is realistic in the long tail and as single events**: a pool's liquidity providers withdrawing (Serum after FTX), a token delisted from one exchange, regional restrictions, withdrawal pauses during a migration. For the 100 largest tokens a whole exchange vanishing is a tail event, and the real stress is depth thinning on every venue at once, since the same market makers quote many venues.
- **On larger tokens the knock-out removed the least credible figure.** Kamino's largest reported venue was BTCC, whose book was several times its day's trading.
- **What the data shows is the gap between quoted depth and where trading happens.** On Kamino (4 Dec), Solana pools held about 1% of quoted depth and over half of 24h volume; BTCC held about 41% of depth and 3% of volume. Across the ten recorded tokens, venues whose book exceeds their day's trading hold 15-79% of quoted depth and 0-8% of volume. Jupiter quotes measure pool depth 1.3-3.9× below CoinGecko's figure.

So the product leads with counted depth (what a holder can rely on, with Solana pools measured through Jupiter), shows quoted depth beside it with the difference itemised, and keeps the knock-out as the stress test: "if the pool you rely on most lost its liquidity". The trusted/reported pass/fail is retired; no venue gets a verdict word.

### Why the framing changed again (5 Dec)

A review of the built app on 5 Dec found the data sound and the question wrong. "What if your biggest venue disappears" is a rare what-if, and the knock-out, the dependence score and the name all centred on it. The question a holder has every day is whether they can get out, and the app answered it only on a secondary page.

The 4 Dec leaderboard run (the 100 largest Solana tokens under the universe rule, $8M to $915M market cap) carries the finding:

- 28 of 100 had under $10,000 of counted sell depth within 2% of the price, and 5 more had none; 60 had under $100,000.
- The median token's counted depth was 0.26% of its market cap.
- Counted depth was a median 52% of quoted depth.

So the order of the product changes, and nothing in the method does:

1. **The wallet is the front door.** Home leads with "how much of what you hold can you sell", the wallet box, and the 100-token finding computed from the latest leaderboard run. Token search comes second.
2. **The position check becomes an exit plan.** One sale, three routes out (every counted venue, Solana pools alone, without the largest venue), each with the share of depth the sale uses and the days it takes at 10% of a day's trading. Days to sell at a share of daily volume is a standard measure of fund liquidity risk.
3. **The leaderboard ranks by counted depth ÷ market cap,** thinnest first, with dependence as a second sort. Rows whose depth is mostly pool estimates are marked.
4. **The knock-out stays as the stress test:** the third route of the exit plan, and the strip interaction.

One method gap closed with it: only the 20 seed tokens had Jupiter-measured pool depth, so the other 80 leaderboard coins were scored on the constant-product estimate, which understates concentrated-liquidity pools 2-8×. The cross-check now rotates through the seeds and every leaderboard coin.

**Reaching retail holders (5 Dec).** Two additions, both on the wallet:

- **Sell now.** One live Jupiter quote per holding for the whole balance, to USDC, beside its value at CoinGecko's price: "17 holdings are worth $3.37M; sold now through Jupiter they return about $2.73M". This is a measured quote at any size, so it is the one price figure the product shows; the rule against price-impact estimates stands. Quotes are asked from the browser (Jupiter is public and keyless), one about every 2 seconds, so each visitor uses their own allowance. More than 25% under value, or no route, is marked.
- **A quote for the sale (5 Dec).** The exit plan asks Jupiter what the chosen sale returns now, against the price a $20 sale gets: "$15K of Kamino returns about $14.9K: 0.6% under". Three calls on first view (buy $20, sell it back, sell the size), one for each size after; from the browser. It answers "what if I sell more than fits in 2%" with a measurement. Solana pools only.
- **Sale size by slider (5 Dec).** The $10K / $100K / $1M presets meant nothing to a holder of $70. The slider runs $1 to $10M on a log scale; the wallet's links carry the holding (`?sell=&held=`), which is marked on the slider beside the depth.
- **Write-offs.** Once the quotes are in, the wallet names the holdings that return under 10% of their value, or have no route even for 1% of the balance, with their paper value against what Jupiter returns. No tax language: cost basis and tax rules are out of scope. When the whole holding has no route, a tenth and then a hundredth are quoted, so a position too large for the pools is told apart from a token nobody buys.
- **Any Solana mint.** Most memecoins are not CoinGecko coins. A token with no coin page is read from its Solana pools alone (`/onchain/networks/solana/tokens/{mint}/pools`, 1 call): pools against SOL, USDC or USDT with a reserve, quoted at 2% of reserve and counted at the 0.51% estimate. The wallet assesses up to 20 of these in their own table; search and `/token/{mint}` open one. Tokens sent to wallets unasked often show a value nobody will pay, which the sell-now quote exposes.

**How it answers the judging criteria.**

| Criterion | How this entry answers it |
| --- | --- |
| Usefulness | One question, answered from a pasted wallet: which of my holdings can I sell, how fast, and through where. The wallet view gives a reason to come back weekly. |
| CoinGecko data at work | Exchange and DEX tickers with ±2% depth, Solana pool reserves and wallet balances, joined per token. It cannot be built from a Solana RPC alone. |
| Execution | Live web app, no login. A judge runs it locally from the README with one environment variable. |
| Solana integration | Solana pools are the depth we measure ourselves, through Jupiter quotes, and for most long-tail tokens the whole market. Wallet connect drives the holdings view. |
| Design and demo | A wallet, the holding that does not fit, its exit plan, then the venue it relies on knocked out. A first-visit explainer and help make the terms plain. |
| Track lens: are the numbers right, is risk handled | A method page, bounded estimates only, and a visible cross-check against live quotes. The product is itself a risk tool. |

**Done means:** every P0 requirement below passes its check, and 20 seed tokens have been verified by hand against CoinGecko's markets tab and Jupiter.

## Scope

P0 is what gets submitted. P1 items are picked up only once every P0 check passes. P2 is after the hackathon.

| ID | Requirement | Priority | Acceptance check |
| --- | --- | --- | --- |
| R1 | Token search by name, ticker or Solana mint address, resolved to a CoinGecko coin ID (a mint with no coin page opens from its pools) | P0 | All 20 seed tokens resolve from each of the three inputs |
| R2 | Venue map: every venue with its ±2% sell depth, share of total, spread, volume share and data flags. Exchanges are grouped by exchange; Solana pools are listed individually. Two totals: quoted depth (CoinGecko's figures) and counted depth (see Method), with the difference itemised. Each venue is labelled measured, estimated or reported; exchanges show depth ÷ 24h volume | P0 | Row depths sum to the displayed total. Stale and anomalous tickers are excluded from the total and listed separately. The itemised difference sums to quoted minus counted |
| R3 | Knock-out and exit plan: click one or more venues to remove them; shows surviving depth and percent lost. A sale of any size from $1 to $10M (a log slider, or typed), by three routes (all venues in the view, Solana pools alone, without the knocked-out or largest venue): the share of depth it uses and the days it takes at 10% of 24h trading (no price-impact estimate). Presets: largest venue, all exchanges, all Solana pools | P0 | Result matches a hand calculation for 5 tokens. The URL encodes the knocked-out venues and the sale size |
| R4 | Dependence score from 0 to 100 with a plain label, computed on counted depth by default | P0 | Formula on the method page reproduces the score for 5 tokens |
| R5 | Wallet view: paste or connect a Solana wallet. Each holding against its sell depth and a day's trading (position ÷ depth, days at 10%), ranked by dependence on one venue and by position size against surviving depth. A live Jupiter quote for selling each holding whole. Tokens with no coin page assessed from their pools | P0 | A test wallet with 10 tokens renders in under 10 seconds |
| R6 | Method page, and "Data by Coingecko API" wherever data appears | P0 | Attribution visible on token, wallet and leaderboard views |
| R7 | Pool-depth cross-check against Jupiter quotes for each token's top pools. Both numbers shown when they differ by more than 25% | P0 | Cross-check runs for the 20 seed tokens (from 5 Dec, also every leaderboard coin) |
| R8 | Snapshot job: per-venue depth saved hourly for a 50-token watchlist, starting day 1 | P0 | 24 hours of snapshots with no gaps longer than 2 hours |
| R9 | Leaderboard of the largest Solana tokens by market cap: hardest to exit first (counted depth ÷ market cap), with dependence on one venue as a second sort (5 Dec) | P1 | Top 100 computed daily |
| R10 | Agent tool: an MCP server exposing `stress_token(token, failed_venue, sell_usd)` and `stress_wallet(address)` | P1 | Callable from Claude Code; returns the same numbers as the page |
| R11 | Share card image per token and knock-out state | P1 | Card renders for a shared URL |
| R12 | Depth history per venue from the snapshots, with venue-disappeared events and the thinnest hour (lowest same-hour total) in the window | P1 | Chart shows at least 7 days by submission |
| R16 | First-visit explainer and help: what quoted and counted depth mean, how to read the chart, what a knock-out does, in plain words | P1 | A first-time visitor can say what the counted figure means without the method page |
| R13 | Alerts when a watched token's dependence crosses a threshold | P2 | |
| R14 | Sizer: the largest position whose exit survives losing the top venue | P2 | |
| R15 | Sell from the wallet page: with their own wallet connected, a holder sells a holding to USDC through Jupiter, signed in their wallet (8 Dec; a Blink after the submission) | P2 | A sale from a connected wallet on production returns Success with its transaction |

**Out of scope:**

- Accounts, logins or saved portfolios.
- Tokens without a Solana mint.
- Full order-book modelling or price-impact curves beyond the ±2% point. (The wallet's sell-now figure and the exit plan's sale quote are live Jupiter quotes, not a model. No dial for other percentages: CoinGecko reports depth at 2% only, so any other distance would be invented for exchanges.)
- Predicting delistings or outages. This is a what-if, not a forecast.
- A pass/fail verdict on any venue. Venues are labelled by what we checked, not judged.
- A mobile app.

## Status (5 Dec)

Checked against the live deploy, the test suite (135 tests pass) and the production D1 on 5 Dec, 04:00 UTC.

- [x] R1 Search. The seed test resolves all 20 from name, ticker and mint.
- [x] R2 Venue map, quoted and counted totals with the difference itemised.
- [x] R3 Knock-out and exit plan. Hand check pinned in `handcheck.test.ts`; the URL carries `?ko=` and `?sell=`.
- [x] R4 Dependence score.
- [x] R5 Wallet view. The example wallet's table drew in 8 s on production for its 70 holdings (item 6 below); a 5-holding wallet read through the MCP tool in under 12 s cold, pools included. Jupiter quotes follow in the browser, one every 2.1 s.
- [x] R6 Method page and attribution on home, token, wallet, leaderboard, search and method.
- [x] R7 Jupiter cross-check. All 20 seeds have checks in `pool_checks` (27 coins so far).
- [x] R8 Snapshots. 29 hourly runs from 3 Dec 23:05 UTC, largest gap 1 h.
- [x] R9 Leaderboard, computed daily.
- [x] R10 MCP tools (5 Dec): `POST /mcp`, `stress_token(token, failed_venue, sell_usd)` and `stress_wallet(address)`, called from Claude Code against the pages' figures.
- [x] R11 Share card. Renders; still leads with the knock-out (see the review list).
- [x] R12 Depth history. Built. The hourly job fills the chart; nothing left to build.
- [x] R16 Explainer and help.
- [ ] R15 Sell from the wallet page (8 Dec). Built; waits on one real sale from a connected wallet on production.

### What is left, in order

One list, top to bottom. Nothing here waits on a date. Ratings from the 5 Dec pass over the live app, for reference: concept 8, wow 6, novelty 7.5, UI/UX 6.5.

1. [x] **Solana pools as the default basis** for the wallet rows and the sale panel, with exchange depth shown as extra for a holder with an account there (5 Dec). The headline depth was mostly exchange books and the Jupiter quote is pools only, so the two disagreed on the first screen:
   - `/token/kamino` at the default $100K said "Fits within 2% of the price" above "Jupiter: no route for a $100K sale". It now says the sale is 4.4× the pools' depth, and 15% of the depth counting exchanges.
   - The wallet showed RENDER at position ÷ depth 0.03× beside a sell-now quote 44% under value. It is now 105× the pool depth, with $6.6M on exchanges under it.
   - 1a. [x] **A quote within 2% overrides the pool figure** (5 Dec). Counted pool depth is too low on the largest tokens: on the pools basis PUMP was 2.6× and RAY 2.5× their pool depth while Jupiter returned each within 2% of value. Only 2 or 3 of their 40 pools are measured; the rest carry the 0.51% estimate, and Jupiter also routes through pools CoinGecko's tickers do not list. A wallet row whose sell-now quote is within 2% of its value is now unmarked ("the quote fits") and left out of the headline count, and the sale panel says "Sells within 2% of the price on Jupiter now". The depth figures themselves are unchanged; measuring more pools for each coin would raise them. After review the threshold is 1 − √0.98 (about 1%), the shortfall of a sale that moves the price 2%, so the override matches the depth's definition (RAY, 1.3% under, is marked again); it applies only to rows over their pool depth, and the sale panel says when the pools figure fits but the quote does not.
2. [x] **Wallet: paper value against the Jupiter total as a running figure** that updates as each quote lands. Today the total appears only after the last quote.
3. [x] **Wallet table from nine columns to five:** token, value, sells for, fits (as a bar), days to sell. "Position ÷ left" and "Days at 10%" get plain names here and on the token page.
4. [x] **Wallet: fold holdings under $10 into a closed disclosure, and fix the `242,755,865×` cell** on bullwifhat (a near-zero depth left). Ten rows of $2 to $8 tokens marked "nothing left" crowd the second table.
5. [x] **Home: lead with the worst row of the leaderboard** ("$52M market cap, $46 of sell depth" on 5 Dec, read live) and a log-log scatter of market cap against counted depth for the 100.
6. [x] **Example wallet that matches the contributor persona,** in place of the exchange hot wallet with $150K to $430K positions. Run the R5 check on it (10 tokens, under 10 s). Kept the exchange hot wallet (5 Dec): no public wallet fits the persona (about 25 Realms DAO treasuries scanned; the best, Psy Finance's, is 90% USDC), and this one makes the point: 19 of 20 holdings larger than their pool depth, Jupiter returning 19% under paper value. The demo says "a wallet", not "a contributor's". R5: the table drew in 8 s on production for its 70 holdings; the quotes take about 100 s more.
7. [x] **Verify the 20 seed tokens by hand** against CoinGecko's markets tab and Jupiter, and fix what disagrees. Done 5 Dec, against CoinGecko's public API and Jupiter: market caps within 0.4% for all 20 and the same top venue in every row (fartcoin's Coinstore is idle, so counted depth drops it anyway). Seven quoted totals were 11% to 96% off in the first pass because the two reads were minutes apart and exchange depth moves that much (Coinstore on FARTCOIN went from $1.74M to $0.27M); read seconds apart, all seven matched within 0.6%. Selling the counted pool depth on Jupiter fell short by 0.5% to 2% for 13 seeds (1% is the target). For six it fell short by less than 0.5%: the pool figure is low, because Jupiter routes through pools the CoinGecko pool list does not carry (BisonFi, Deriverse, Scorch, GoonFi). SOON's $701 fell short by 2.5%, so its one measured pool is slightly high. Nothing to fix in the method; the low side is the one the quote override covers.
8. [x] **Share card: lead with depth against market cap,** not "Without Binance, $602K of $732K left".
9. [x] **Wallet: a "Sell on Jupiter" link on each row** (a link, not the R15 Blink).
10. [x] **Token page: one line in place of the routes table** when all three routes say "under a day", and drop the right rail's repeat of the headline figure.
11. [x] **Leaderboard: the last column is cut off at 1440px.** Wallet: a skeleton in place of "Reading holdings and venue depth…".
12. [x] **Leaderboard: a "thinnest hour this week" column** for watchlist coins. Shown as a "7-day low" line under the sell depth, since the 50 watchlist coins are mostly the larger ones lower in the table; a column would be blank for most of the first rows.
13. [x] **Token page: name depth drops as events** ("depth fell 71% for an hour on 4 Dec").
14. [x] **R10 MCP tools** (P1). Built 5 Dec: `POST /mcp` on the Worker, two tools.
    - `stress_token(token, failed_venue, sell_usd)`: the token page's counted figures for a failed venue (a venue, a DEX, the largest, all exchanges or all pools) and a sale. Left out, `failed_venue` removes nothing: the sale is set against every venue, and the result still gives the depth left without the largest venue, as the headline does. Checked from Claude Code; the figures match the page for Kamino with Binance out.
    - `stress_wallet(address)`: the wallet page's ranking on counted pool depth, without its Jupiter quotes. Counts are split by coin page; unassessed holdings are listed with their reason; the note says how many holdings' pool depth is mostly Jupiter-measured. Rate-limited as the wallet page is (3 a minute per address).
    - The README's "Use it from an agent" section has the install line and example questions.
15. [x] **README:** setup steps a judge can follow, "How Coingecko API is used", "How Solana is used", and the statement that all work is from 1 Dec.
16. [ ] **Public GitHub repo,** after the leak check over the whole history. Search GitHub for similar hackathon entries.
17. [ ] **Screenshots (2 to 4) and the demo video** (3 minutes or less), from the demo script. Screenshots done 5 Dec (`docs/screenshots/`); recording notes are under the demo script. The video is left.
18. [ ] **Submit on Superteam Earn,** in the Trading & Financial Markets track only.

## Screens and flows

Four screens and one tool. Information layout comes first; visual styling is a later pass.

### Home

- The question ("How much of what you hold can you actually sell?"), then the wallet box (paste or connect) and an example wallet.
- Token search by name, ticker or mint address second, and the first-visit explainer closed.
- The finding, from the latest leaderboard run: the token with the least counted depth for its market cap, how many of the 100 largest Solana tokens have under $10,000 of counted sell depth, a log-log scatter of market cap against counted depth for the 100 (each dot opens its token), and the median depth ÷ market cap.

### Token page

Layout from 5 Dec: under the title, two panels. "The token" gives counted depth, the largest venue and what is left without it, and depth as a share of market cap. "Your sale" gives the sale control, whether it fits, the Jupiter quote and the three routes. Then the knock-out controls and the depth strip. The venue table, depth history, pool checks and markets left out are closed disclosures. The first screen went from about 25 separate items to about 12; the content below is unchanged.

1. **Header.** Token name, market cap, counted ±2% sell depth with its parts (measured in Solana pools, estimated in pools, exchanges that turn their book over daily) beside quoted depth, dependence score with its label, and data age. Where trading happens: the Solana pools' share of depth and of 24h volume.
2. **Venue bars.** One horizontal bar per venue, sorted by sell depth. Each row shows venue name, type (exchange or Solana pool, as a text label as well as a colour), depth in USD, share of total and spread.
3. **Knock-out.** Clicking a bar strikes it through and removes it from the total. Preset buttons remove the largest venue, all exchanges or all pools. A reset button restores everything.
4. **Exit plan.** Surviving depth and percent lost under the strip. Then one sale (a log slider from $1 to $10M, or typed; the depth within 2% and the holding the reader came from are marked on it) in a sentence and by three routes (all counted venues, Solana pools only, without the largest or knocked-out venue): depth, sale ÷ depth, 24h trading, and days at 10% of trading.
5. **Cross-check strip.** For Solana pools, the Jupiter-derived depth beside the CoinGecko-derived figure.
6. **Excluded data.** A collapsed list of stale or anomalous tickers that were left out, so the total can be audited.

### Wallet page

- Input: paste an address, or connect a wallet.
- Output: a table of holdings with value, the sell-now Jupiter quote and its difference from value, sell depth, position ÷ depth, days to sell at 10% of trading, top venue and its share, surviving depth after losing that venue, and position size divided by surviving depth. Positions larger than the depth, and rows where the position exceeds surviving depth, are flagged.
- Each row links to the token page with the position as the sale in its exit plan.
- A second table for up to 20 holdings with no CoinGecko coin page, assessed from their pools. The totals at CoinGecko's prices and at Jupiter's quotes head each table.

### Method page

- The formulas in the next section, in plain words, with one worked example.
- What the numbers do not capture.

### Agent tool (P1)

- `stress_token(token, failed_venue)` takes a mint address or coin ID and a venue identifier, or the keyword `largest`.
- It returns total depth, surviving depth, percent lost, the dependence score and the list of venues with shares, as JSON, with the data timestamp.

### Edge states to design

- Token has no exchange listing: show pools only, and say so.
- Token has no depth data at all: show volume share and a clear "depth unavailable" state. Never show zero as if it were measured.
- More than 100 tickers: page through all of them before computing totals.

## Data and method

One CoinGecko endpoint carries most of the product: coin tickers with depth, which the [docs](https://docs.coingecko.com/reference/coins-id-tickers) say cover both exchanges and DEXs. Base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`.

| Purpose | Endpoint | Notes |
| --- | --- | --- |
| Venue depth | `/coins/{id}/tickers?depth=true&order=volume_desc` | 100 tickers per page, refreshed every 60 seconds. Uses `cost_to_move_down_usd`, `cost_to_move_up_usd`, `bid_ask_spread_percentage`, `converted_volume.usd`, `market.identifier`, `is_stale`, `is_anomaly`, `trust_score` |
| Mint to coin ID | `/onchain/networks/solana/tokens/{address}/info` | Returns `coingecko_coin_id`, name, symbol and image |
| Coin ID to mint | `/coins/list?include_platform=true` | Cache daily. Not called yet; the probe read each mint from the coin's platforms field instead, which worked for all ten tokens |
| Solana pools | `/onchain/networks/solana/tokens/{address}/pools` | `reserve_in_usd`, volume and DEX per pool. Confirmed by the probe, which got 20 pools back per token |
| Wallet holdings | `/onchain/wallets/{address}/balances` | Solana supported since 1 Dec per the changelog. Not yet probed |
| Leaderboard universe (P1) | `/coins/megafilter` | Released 1 Dec. The probe showed it requires a vs_currency parameter; the rest are not yet read |
| Pool cross-check | Jupiter quote API | Not CoinGecko. Used only to verify pool depth |

### Method

1. **Sell depth per venue.** For an exchange, sum `cost_to_move_down_usd` across that exchange's tickers for the token, skipping any with `is_stale` or `is_anomaly` set. For a Solana pool, use the ticker's depth figure when present.
2. **Pool fallback.** When a pool has no depth figure, estimate it from reserves. For a constant-product pool, selling enough to move the price down 2% takes about 0.51% of `reserve_in_usd`. Mark the row "estimated". For concentrated-liquidity pools, search Jupiter quotes for the input size that produces a 2% impact, and use that.
3. **Total and shares.** Total depth is the sum over venues. A venue's share is its depth divided by the total.
4. **Knock-out.** Surviving depth is the total minus the removed venues. Percent lost is one minus surviving over total.
5. **Dependence score.** 100 times the largest venue's share. Labels: under 35 is spread, 35 to 65 is concentrated, over 65 is single-venue. Also report the sum of squared shares for readers who want a concentration index.
6. **Exit plan.** For a sale of size X against a route's depth D, show X ÷ D: "uses N% of the depth within 2%" when X is at most D, "N× the depth within 2%" when it is larger. No price-impact estimate (changed 4 Dec; the linear 2% × X ÷ D figure implied a precision the ±2% point does not have). Beside it, days to sell: X ÷ (10% × V), with V the route's last 24 hours of trading (added 5 Dec). The routes are Solana pools alone, all venues in the view, and the venues left after the knock-out (or without the largest). Whether the sale fits is judged on the Solana pools (5 Dec): a wallet sells there and the Jupiter quote is routed there. The sale against every venue, exchanges included, is given in a second line for a holder with exchange accounts. A knocked-out pool leaves the pools route.
7. **Wallet ranking.** For each holding, position value ÷ the depth of its Solana pools and days to sell at 10% of the pools' trading, and position value divided by the pool depth left without the largest pool (on pools from 5 Dec; before, on every venue). Flag ratios above 1. Depth on exchanges is shown under the pool depth and is not in the ratios. For a holding larger than its pool depth, a sell-now quote within 1 − √0.98 (about 1%) of its value, what a sale that moves the price 2% returns, clears the row's flag (`quoteFits`): the quote is a measurement and the pool depth mostly an estimate.

**Counted depth (4 Dec, replaces trusted depth).** Steps 3 to 7 run twice, once on quoted depth (as CoinGecko reports it) and once on counted depth. trust_score is null on every ticker, so it plays no part. Counted depth is the sum of:

- **Solana pools, measured**: CoinGecko's figure scaled by a converged Jupiter check from the last 48 hours.
- **Solana pools, estimated**: the constant-product ±2% depth, 0.51% of reserve, where no check converged. CoinGecko reports 2% of reserve for every pool, about 4× that.
- **Exchanges that turn their book over daily**: reported depth no larger than 24h volume.

Exchanges whose book is larger than a day's trading are labelled idle and left out of counted depth, with their ratio shown. That is a description, not a verdict: a real book on a quiet pair is idle too.

The constant-product figure comes from this relation, where `x` is the token reserve and `d` the amount sold:

```latex
\frac{p'}{p} = \left(\frac{x}{x+d}\right)^2 = 0.98 \;\Rightarrow\; \frac{d}{x} \approx 0.0102, \qquad \text{depth} \approx 0.0102 \times \frac{\text{reserve}}{2} \approx 0.0051 \times \text{reserve}
```

### What the method page must admit

- Depth at ±2% is displayed depth, not guaranteed execution.
- The what-if is static. In reality some liquidity would move to the surviving venues, and some arbitrage links would break.
- Exchange depth is self-reported through the exchange's API.
- Whether an idle book would fill is unknown. It is left out of counted depth, not called fake.
- The thinnest hour covers the snapshot window only (about 10 days by submission). It is a replay, not a tail estimate.

### Call budget

The Analyst key allows 500,000 calls a month at 500 a minute, shared with the other entry. Keep this project under 150,000: about 2,400 a day for the hourly 50-token watchlist, about 580 a day for the Jupiter cross-check's ticker and pool reads (8 tokens an hour from 5 Dec), about 250 a day for the leaderboard, the rest for on-demand lookups behind a 60-second cache. A wallet view adds 1 call for each of up to 20 holdings with no coin page. Sell-now quotes go to Jupiter from the browser and cost no CoinGecko calls.

## Architecture, stack and Solana integration

Default stack: TypeScript throughout, Next.js on Vercel, Postgres on Neon with Drizzle. I chose Next.js because Solana's wallet adapter and Blink tooling are React-first. Swap it if your agents are faster elsewhere; nothing below depends on it.

**Components:**

- **Web app.** Next.js pages for home, token, wallet and method. Server routes call the data layer; the browser never sees the API key.
- **Data layer.** A CoinGecko client with a 60-second cache that matches the API's own refresh, a rate limiter held well under 500 calls a minute, and paging for tickers. Pure functions for the method, with unit tests.
- **Snapshot job.** A scheduled function that saves per-venue depth for the watchlist every hour.
- **Cross-check.** A small Jupiter quote client used by the token page and by the accuracy tests.
- **MCP server (P1).** A separate package that wraps the same data layer.

**Tables:**

| Table | Key fields |
| --- | --- |
| `tokens` | coin ID, Solana mint, name, symbol, on watchlist |
| `venues` | venue ID, type (exchange or pool), name, DEX, pool address |
| `depth_snapshots` | token, venue, timestamp, sell depth USD, buy depth USD, spread, volume USD, method (reported, estimated, quoted), flags |

**Solana integration:**

- **Onchain data.** Solana pools appear beside exchanges in every venue map.
- **Wallet.** Connect with the standard wallet adapter, or paste an address. Reading holdings needs no signature.
- **Jupiter.** Live quotes verify the pool-side depth.
- **No transactions in P0.** A Blink that exits a position is P2, so the demo needs no funded wallet.

**Secrets and rules:**

- The API key lives only in the CG_API_KEY environment variable, loaded from 1Password at the start of a session. Commit `.env.example`, never `.env`. A leaked key disqualifies the entry.
- All work is new from 1 Dec. No recipe from the Builder Kit is reused.

## Milestones and submission checklist

The hard deadline is 15 Dec 2026 at 23:59 UTC, which is 6:59 PM ET. The order of work is "What is left, in order" under Status; it has no dates.

**Submission checklist:**

- [x] Live app link that works without login
- [ ] Public GitHub repo, with no key in the history
- [ ] Demo video of 3 minutes or less
- [x] README with setup steps a judge can follow
- [x] `.env.example`
- [x] README section "How Coingecko API is used"
- [x] README section "How Solana is used"
- [x] 2 to 4 screenshots (`docs/screenshots/`, in the README)
- [x] "Data by Coingecko API" visible wherever data appears
- [x] Statement that all work was built from 1 Dec
- [ ] Entered in the Trading & Financial Markets track only

## Risks, probes and demo script

The whole idea rests on one unverified fact: that the depth fields are populated for enough venues of enough Solana tokens. The first probe confirmed the fields are populated; the results follow.

### Probe results, 3 Dec: go, with one design change

The depth data exists, but reported depth cannot be taken at face value. These figures come from the run at 19:48 UTC across ten Solana tokens. The summary is in `docs/probe_results.json`.

- **Coverage.** 716 of 739 exchange tickers and 265 of 266 DEX tickers carried a sell-depth figure. All ten tokens resolved to a Solana mint and returned pools. No token needed more than two pages of tickers.
- **DEX depth is reported.** DEX tickers carry depth figures, so the reserve formula becomes a cross-check, not the main path.
- **The problem.** Small exchanges dominate reported depth. BTCC was the largest venue for six of the ten tokens, at 18% to 58% of the total, with figures clustered between $1.1 million and $2.5 million. Binance showed 3.4% of BONK's reported depth. My read is that some of this depth is not real liquidity, but the first probe did not record volume or trust score, so that is unconfirmed.
- **Solana pools are a small share** of reported depth for these tokens. A DEX reached the top five venues only for Popcat, at 6.6%.
- **Coins megafilter** requires a `vs_currency` parameter.
- **Key.** 500 calls a minute and 500,000 a month, as expected.

**The design change: two depth totals, not one.**

- **Reported depth** is every venue's figure as given.
- **Trusted depth** counts only venues that pass a trust rule. The starting rule is a green trust score and reported depth no larger than the venue's 24-hour volume. The second probe will show whether those thresholds are sensible.
- The token page defaults to trusted depth, shows the gap between the two as its own number, and lets the reader switch.
- Superseded on 4 Dec by counted depth; see "Why the framing changed" and Method.
- This turns a data-quality problem into the product's strongest answer to "are the numbers right?"

**Next step:** run `lvs_trust_probe.py` from the repo root, with `CG_API_KEY` exported. It records volume, trust score and spread per venue, prints each token's top venue under all three rules, and writes `lvs_trust_results.json`.

### Probes, first set run on 3 Dec

1. **Depth coverage.** Call tickers with `depth=true` for five Solana tokens that trade on both exchanges and pools, from large to small. Record how many tickers carry non-null `cost_to_move_down_usd`, split by exchange and DEX.
2. **DEX depth.** If DEX tickers carry depth, compare three pools against the reserve formula and against Jupiter quotes. If they do not, the fallback becomes the main path for pools.
3. **Ticker volume.** For a large token, count pages and the share of tickers flagged stale or anomalous.
4. **Wallet balances.** Call the balances endpoint for a Solana address and check that holdings come back with mints that resolve to coin IDs.

**Go or no-go:** proceed if at least three of the five tokens have depth on their top two exchanges. If exchange depth is mostly empty, stop and switch this track to Sizer, which needs only pool data.

### Risks

| Risk | Mitigation |
| --- | --- |
| Depth is only the ±2% point | Show bounded statements, never a price-impact curve |
| Pool depth is missing or wrong for concentrated liquidity | Reserve formula for constant-product pools, Jupiter quote search for the rest, and a visible cross-check |
| Few very small tokens have exchange listings | Aim the examples at mid-sized Solana tokens with one to three listings. For pure-DEX tokens the page still shows single-pool dependence, which is common |
| A static what-if overstates the loss | Say so on the method page and on the result panel |
| No history to replay a real delisting | Snapshots from day 1; the demo uses live data |
| Reads as one more dashboard | One interaction, one number, one sentence of conclusion per page |
| Shared call budget runs out | Hourly snapshots for 50 tokens only; 60-second cache on lookups |
| An existing tool surfaces late | Two searches found none. Search GitHub for hackathon entries again before making the repo public (item 16) |

### Decisions for you

- [x] Keep "Last Venue Standing" as the public name. Kept (4 Dec); renamed Soundings on 5 Dec, once the knock-out became the stress test and no longer the product, then Underkeel the same day: another entry in this hackathon (github.com/hhddyhiid/soundings, 3 Dec) is called Soundings. Under-keel clearance is the depth of water under a ship. The repo, Worker and database keep the first name.
- [x] Next.js default, or another stack? Cloudflare Workers with Hono, React SPA and D1 (3 Dec).
- [x] Which P1 item: the MCP tool or the share card? Share card (R11, 4 Dec).

### Demo script, 3 minutes

Every figure is read live on the day and timestamped on screen.

1. **0:00 to 0:20.** The hook, on home: "N of the 100 largest Solana tokens have under $10,000 of sell depth within 2% of the price." Read N live.
2. **0:20 to 0:50.** A wallet: the example on Home, which holds about 70 Solana tokens. Read what it is worth on paper against what Jupiter quotes for selling it now, then the holdings larger than their sell depth and the days each takes.
3. **0:50 to 1:25.** Open the worst holding. The answer line, then quoted depth and the itemised difference (idle exchange books, pool depth measured through Jupiter).
4. **1:25 to 1:55.** The exit plan for the holding's size: the share of depth it uses, the days at 10% of trading, and Solana pools alone against needing an exchange account.
5. **1:55 to 2:20.** The stress test: knock out the venue the holder relies on most and read what is left. Depth over time: the thinnest hour.
6. **2:20 to 2:45.** Method and help: the Jupiter cross-check, what counts and why. The CoinGecko endpoints and the Solana pieces.
7. **2:45 to 3:00.** Close on the leaderboard: the largest Solana tokens that are hardest to exit today.

Recording notes (5 Dec):

- Screens, in order: `/`; the example wallet linked from Home; the worst holding's link from the wallet, which carries `?sell=` and `?held=`; on that page "Largest venue" in the knock-out row, then "Depth over time" opened; `/method?token=<same coin>`; `/leaderboard`.
- Open the wallet before recording and let it finish: about 20 holdings take about 100 s of Jupiter quotes at one call every 2.1 s. Quotes are kept 5 minutes in the tab, so record within that.
- Token reports are kept 60 s, so figures can change between takes; read them off the screen in each take.
- Pick a holding that does not fit and has a depth drop in its history, so beats 3 to 5 use one token.
