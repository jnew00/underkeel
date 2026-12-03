# PRD: Last Venue Standing

Updated 3 Dec 2026 · Jason

## Summary

Last Venue Standing shows how much of a Solana token's sellable depth survives if its biggest venue disappears. It is the entry for the Trading & Financial Markets track of the Long Tail hackathon, due 15 Dec 2026 at 23:59 UTC, with a target submission of 14 Dec. The repo and working directory are named last-venue-standing.

**The problem.** A token's liquidity is usually quoted as one number. In practice it sits on a handful of exchanges and pools, and often mostly on one. When that venue delists the token, pauses withdrawals or loses its liquidity providers, holders find out how little was anywhere else. Nothing self-serve answers "what is left if this venue goes away?" for smaller tokens.

**Who it is for.**

- **Primary: a treasurer or fund holding smaller Solana tokens.** Wants to know which holdings depend on a single venue, weekly.
- **Secondary: a token team or market maker.** Wants to see where their own depth is concentrated.
- **Tertiary: a trader sizing a position.** Wants to know the exit still works on a bad day.

**How it answers the judging criteria.**

| Criterion | How this entry answers it |
| --- | --- |
| Usefulness | One question, answered in one click. The wallet view gives a reason to come back weekly. |
| CoinGecko data at work | Exchange and DEX tickers with ±2% depth, Solana pool reserves and wallet balances, joined per token. It cannot be built from a Solana RPC alone. |
| Execution | Live web app, no login. A judge runs it locally from the README with one environment variable. |
| Solana integration | Solana pools are half of every chart. Wallet connect drives the holdings view. Jupiter quotes check the pool-side numbers. |
| Design and demo | The demo is a single interaction: click a venue and watch the depth fall. |
| Track lens: are the numbers right, is risk handled | A method page, bounded estimates only, and a visible cross-check against live quotes. The product is itself a risk tool. |

**Done means:** every P0 requirement below passes its check, and 20 seed tokens have been verified by hand against CoinGecko's markets tab and Jupiter.

## Scope

P0 is what gets submitted. P1 items are picked up only once every P0 check passes. P2 is after the hackathon.

| ID | Requirement | Priority | Acceptance check |
| --- | --- | --- | --- |
| R1 | Token search by name, ticker or Solana mint address, resolved to a CoinGecko coin ID | P0 | All 20 seed tokens resolve from each of the three inputs |
| R2 | Venue map: every venue with its ±2% sell depth, share of total, spread, volume share and data flags. Exchanges are grouped by exchange; Solana pools are listed individually. Every total is shown twice, as reported depth and as trusted depth | P0 | Row depths sum to the displayed total. Stale and anomalous tickers are excluded from the total and listed separately |
| R3 | Knock-out: click one or more venues to remove them. Shows surviving depth, percent lost and the bounded cost to sell $10,000 and $100,000. Presets: largest venue, all exchanges, all Solana pools | P0 | Result matches a hand calculation for 5 tokens. The URL encodes the knocked-out venues |
| R4 | Dependence score from 0 to 100 with a plain label, computed on trusted depth by default | P0 | Formula on the method page reproduces the score for 5 tokens |
| R5 | Wallet view: paste or connect a Solana wallet. Holdings ranked by dependence on one venue and by position size against surviving depth | P0 | A test wallet with 10 tokens renders in under 10 seconds |
| R6 | Method page, and "Data by Coingecko API" wherever data appears | P0 | Attribution visible on token, wallet and leaderboard views |
| R7 | Pool-depth cross-check against Jupiter quotes for each token's top pools. Both numbers shown when they differ by more than 25% | P0 | Cross-check runs for the 20 seed tokens |
| R8 | Snapshot job: per-venue depth saved hourly for a 50-token watchlist, starting day 1 | P0 | 24 hours of snapshots with no gaps longer than 2 hours |
| R9 | Leaderboard of the most venue-dependent Solana tokens among the largest by market cap | P1 | Top 100 computed daily |
| R10 | Agent tool: an MCP server exposing `stress_token(token, failed_venue)` | P1 | Callable from Claude Code; returns the same numbers as the page |
| R11 | Share card image per token and knock-out state | P1 | Card renders for a shared URL |
| R12 | Depth history per venue from the snapshots, with venue-disappeared events | P1 | Chart shows at least 7 days by submission |
| R13 | Alerts when a watched token's dependence crosses a threshold | P2 | |
| R14 | Sizer: the largest position whose exit survives losing the top venue | P2 | |
| R15 | A Blink that swaps out of a position through Jupiter | P2 | |

**Out of scope:**

- Accounts, logins or saved portfolios.
- Tokens without a Solana mint.
- Full order-book modelling or price-impact curves beyond the ±2% point.
- Predicting delistings or outages. This is a what-if, not a forecast.
- A mobile app.

## Screens and flows

Four screens and one tool. Information layout comes first; visual styling is a later pass.

### Home

- A search box that accepts a name, ticker or mint address.
- Three example tokens chosen to show different shapes: spread across venues, exchange-dependent, single-pool.
- A teaser of the leaderboard once R9 exists.

### Token page

1. **Header.** Token name, market cap, total ±2% sell depth, dependence score with its label, and data age.
2. **Venue bars.** One horizontal bar per venue, sorted by sell depth. Each row shows venue name, type (exchange or Solana pool, as a text label as well as a colour), depth in USD, share of total and spread.
3. **Knock-out.** Clicking a bar strikes it through and removes it from the total. Preset buttons remove the largest venue, all exchanges or all pools. A reset button restores everything.
4. **Result panel.** Surviving depth, percent lost, and the cost-to-sell row for $10,000 and $100,000, each marked as an estimate or as "exceeds available depth".
5. **Cross-check strip.** For Solana pools, the Jupiter-derived depth beside the CoinGecko-derived figure.
6. **Excluded data.** A collapsed list of stale or anomalous tickers that were left out, so the total can be audited.

### Wallet page

- Input: paste an address, or connect a wallet.
- Output: a table of holdings with value, top venue and its share, surviving depth after losing that venue, and position size divided by surviving depth. Rows where the position exceeds surviving depth are flagged.
- Each row links to the token page with the top venue already knocked out.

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
6. **Cost to sell.** For a sale of size X against surviving depth S: if X is at most S, show an approximate impact of 2% times X over S. If X is larger than S, show "exceeds the 2% depth by N times" and no price estimate.
7. **Wallet ranking.** For each holding, divide position value by the depth that survives losing its top venue. Flag ratios above 1.

**Added after the first probe: trusted depth.** Steps 3 to 7 run twice, once on reported depth and once on trusted depth. A venue counts toward trusted depth when its trust score is green and its reported sell depth is no larger than its 24-hour volume. Both thresholds are provisional until the second probe returns.

The constant-product figure comes from this relation, where `x` is the token reserve and `d` the amount sold:

```latex
\frac{p'}{p} = \left(\frac{x}{x+d}\right)^2 = 0.98 \;\Rightarrow\; \frac{d}{x} \approx 0.0102, \qquad \text{depth} \approx 0.0102 \times \frac{\text{reserve}}{2} \approx 0.0051 \times \text{reserve}
```

### What the method page must admit

- Depth at ±2% is displayed depth, not guaranteed execution.
- The what-if is static. In reality some liquidity would move to the surviving venues, and some arbitrage links would break.
- Exchange depth is self-reported through the exchange's API.

### Call budget

The Analyst key allows 500,000 calls a month at 500 a minute, shared with the other entry. Keep this project under 150,000: about 2,400 a day for the hourly 50-token watchlist, the rest for on-demand lookups behind a 60-second cache.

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

Target submission is 14 Dec 2026. The hard deadline is 15 Dec 2026 at 23:59 UTC, which is 6:59 PM ET. Dates assume this runs alongside The Long Tail Times, with agents doing most of the build.

1. **Thu 3 Dec.** The first probe ran and passed. Still to do: run the second probe, create the repo, pick the 20 seed tokens, and start the snapshot job so history begins.
2. **Fri 4 to Sat 5 Dec.** Data layer: resolver, ticker ingestion with paging and flags, pool fallback, Jupiter cross-check, unit tests on every formula.
3. **Sun 6 to Mon 7 Dec.** Token page with knock-out, and the method page.
4. **Tue 8 to Wed 9 Dec.** Wallet view. Leaderboard if time allows.
5. **Thu 10 Dec.** Accuracy day. Hand-check all 20 seed tokens against CoinGecko's markets tab and Jupiter, and fix what disagrees.
6. **Fri 11 Dec.** One P1 item, either the MCP tool or the share card. Empty states and polish.
7. **Sat 12 Dec.** README, screenshots, deploy, then freeze features.
8. **Sun 13 Dec.** Record the demo video.
9. **Mon 14 Dec.** Submit on Superteam Earn.

**Submission checklist:**

- [ ] Live app link that works without login
- [ ] Public GitHub repo, with no key in the history
- [ ] Demo video of 3 minutes or less
- [ ] README with setup steps a judge can follow
- [ ] `.env.example`
- [ ] README section "How Coingecko API is used"
- [ ] README section "How Solana is used"
- [ ] 2 to 4 screenshots
- [ ] "Data by Coingecko API" visible wherever data appears
- [ ] Statement that all work was built from 1 Dec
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
| An existing tool surfaces late | Two searches found none. Search GitHub for hackathon entries again on 10 Dec |

### Decisions for you

- [ ] Keep "Last Venue Standing" as the public name, or give it a studio name?
- [ ] Next.js default, or another stack?
- [ ] Which P1 item on 11 Dec: the MCP tool or the share card?

### Demo script, 3 minutes

1. **0:00 to 0:20.** The hook: "This token shows $4 million of liquidity. Here is how much is left if one exchange turns it off." Use real figures from the chosen token.
2. **0:20 to 0:50.** Search the token. Walk the venue bars: exchanges and Solana pools side by side, the dependence score.
3. **0:50 to 1:20.** Click the largest venue. The total falls; read the surviving depth and the cost-to-sell line aloud.
4. **1:20 to 1:55.** Paste a wallet. Show the holding whose position is larger than its surviving depth.
5. **1:55 to 2:20.** Method page and the Jupiter cross-check: the numbers are bounded and verified.
6. **2:20 to 2:45.** Name the CoinGecko endpoints used and the Solana pieces.
7. **2:45 to 3:00.** Close on the leaderboard: the most venue-dependent tokens on Solana today.
