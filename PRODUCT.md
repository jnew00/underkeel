# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

First audience for design decisions: hackathon judges and viewers of the demo video (Long Tail hackathon, CoinGecko API × Superteam, Trading & Financial Markets track). They give the product a 3-minute video and a short click-through, and judge whether the numbers are right and whether risk is handled.

The product's own users, per `docs/PRD.md`: treasurers and funds holding small Solana tokens, who check weekly how exposed a holding is to one venue; token teams and market makers; traders sizing an exit.

## Product Purpose

Shows how much of a Solana token's ±2% sell depth survives if its biggest venue, an exchange or a Solana pool, goes away. Success is a reader who can say, after one look, how dependent a token is on a single venue and what selling $10k or $100k would cost without it, and who can audit every figure behind that answer.

## Positioning

It joins CoinGecko's exchange and DEX tickers (±2% depth per market), Solana pool reserves and wallet balances per token, then knocks venues out to show what is left. A trusted view drops depth that is larger than a venue's own 24h volume, and Solana pool depth is checked against live Jupiter quotes. A Solana RPC alone cannot produce this.

## Operating Context

- Screens: Home (search, three example tokens, example wallet), Token page (headline answer, dependence score, facts, knock-out controls and presets, result panel with cost to sell, venue table with bars and flags, Jupiter cross-check table, venues left out of trusted depth, excluded tickers), Wallet page (paste or connect a Solana wallet; holdings ranked by position ÷ depth left without the top venue), Method page (the method in plain words, a worked example on live data, what the numbers do not capture), Search results.
- All view state lives in the URL (`?view=trusted|reported`, `?ko=<venue ids>`), so any state can be linked.
- The demo is recorded on desktop; the pages must also work on a phone.

## Capabilities and Constraints

- React 19 SPA in `src/web/`, plain CSS in `src/web/styles.css`, served by one Cloudflare Worker. No CSS framework. Ask before adding a dependency.
- Every number shown comes from real API data; nothing is invented, including in examples and placeholders.
- "Data by Coingecko API" must be visible wherever data appears (token, wallet, method and any leaderboard view).
- Figures are estimates with stated bounds: a sale larger than surviving depth is shown only as a multiple, never as a price.
- Terms used across the product: reported depth, trusted depth, venue, Solana pool, knock-out, surviving depth, dependence score (spread under 35, concentrated 35 to 65, single-venue over 65), measured (Jupiter) and estimated (0.51% of reserve) pool depth.

## Brand Commitments

Name: Underkeel, with the line "exit liquidity for what you hold" (renamed from Last Venue Standing on 5 Dec, briefly Soundings that day until another entry in the same hackathon turned out to use it). No logo, colours or other brand assets exist yet.

Rejected by the user for this product: the generic crypto dashboard look (dark mode, neon accents, glowing charts), hype or meme energy, numbers hidden behind charts or flourish, and safe corporate-fintech blandness.

## Evidence on Hand

- Live data from the deployed Worker for any token with a Solana mint; recorded API responses in `fixtures/`.
- Method and decisions: `docs/PRD.md`, `AGENTS.md`; the method page at `/method`.
- Example tokens chosen for distinct shapes: raydium (spread), pyth-network (about half on one exchange), bc-token (almost all in one Solana pool). Example wallet: `2UL8hbNaoErAYNePqgQYPP9yDCDRZGWbzKW4krLqkhNL`.
- No testimonials, users, partners or benchmarks exist; none may be implied.

## Product Principles

- Every figure is auditable: the row depths sum to the total shown, and the method behind each number is one click away.
- State the bound, never a false precision: estimates are marked, and sales beyond the measured depth get no price.
- Show both views: reported depth beside trusted depth, CoinGecko's pool figure beside Jupiter's.
- The answer comes first: what is lost if the top venue goes, in one sentence, before any table.
