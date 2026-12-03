# Last Venue Standing

Shows how much of a Solana token's ±2% sell depth survives if its biggest venue goes away. Entry for the Trading & Financial Markets track of the Long Tail hackathon (CoinGecko API × Superteam). Submit 14 Dec 2026; hard deadline 15 Dec 2026 23:59 UTC. `docs/PRD.md` is the source of truth for scope and method.

## Rules

- All code is new work for this hackathon, from 1 Dec 2026. Do not copy any CoinGecko Builder Kit recipe.
- The CoinGecko key lives in 1Password (vault Dev). `env.op` holds the `op://` reference and is committed; run anything that needs the key with `opr <command>`, which puts `CG_API_KEY` in that command's environment only. Never print it, log it, write it to a file or commit it. No `.env` files. A leaked key disqualifies the entry.
- Every number shown must come from real API data. Tests run on recorded responses in `fixtures/`; never invent sample data.
- Show "Data by Coingecko API" wherever data appears (`src/components/Attribution.tsx`).
- Confirm endpoint paths and fields with the `coingecko-docs` MCP server before coding against them.
- Keep scope to P0. Ask before adding a dependency P0 does not need.
- The API key is server-side only: CoinGecko is called from server components and scripts, never from the browser.

## Commands

```bash
opr npm run dev               # http://localhost:3000/token/kamino
npm test                      # Vitest on fixtures, offline, no key needed
npm run typecheck
opr npm run record:fixtures   # re-record fixtures/coingecko/tickers/* (~15 calls)
opr python3 lvs_trust_probe.py  # venue trust probe -> lvs_trust_results.json (~40 calls)
opr sh -c 'git grep -qF "$CG_API_KEY" && echo LEAK || echo clean'  # before every commit
```

Call budget: under 150,000 calls/month for this project (the key's 500k/month and 500/minute are shared with another entry).

## Method notes not in the PRD

- `trust_score` is null on every ticker (1,005 of 1,005 recorded), so "trusted depth" uses only the volume test: a venue counts when its sell depth is no larger than its 24h volume (`src/lib/method/trust.ts` has the evidence).
- DEX tickers return base/target addresses uppercased; Solana DEX tickers are recognised by uppercased-base58 shape. They carry no pool address, so DEXs are grouped by `market.identifier` like exchanges, for now.
- When the coin is the quote asset of a pair, its sell depth is `cost_to_move_up_usd`.
- CoinGecko's DEX ticker depth is about 2% of pool reserve, roughly 3.9× the constant-product estimate (0.51% of reserve). To be settled by the Jupiter cross-check (R7).

## P0 requirements

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| R1 | Token search by name, ticker or Solana mint, resolved to a CoinGecko coin ID | All 20 seed tokens resolve from each of the three inputs |
| R2 | Venue map: every venue with ±2% sell depth, share, spread, volume share, data flags. Exchanges grouped; Solana pools individually. Every total shown as reported and trusted depth | Row depths sum to the displayed total. Stale and anomalous tickers excluded from the total and listed separately |
| R3 | Knock-out: remove venues by click or preset (largest, all exchanges, all Solana pools). Surviving depth, % lost, bounded cost to sell $10k and $100k | Matches a hand calculation for 5 tokens. URL encodes the knocked-out venues |
| R4 | Dependence score 0-100 with label, on trusted depth by default | Method-page formula reproduces the score for 5 tokens |
| R5 | Wallet view: paste or connect a Solana wallet; holdings ranked by single-venue dependence and position ÷ surviving depth | A 10-token test wallet renders in under 10 s |
| R6 | Method page, and "Data by Coingecko API" wherever data appears | Attribution visible on token, wallet and leaderboard views |
| R7 | Pool-depth cross-check against Jupiter quotes for each token's top pools; both shown when >25% apart | Runs for the 20 seed tokens |
| R8 | Snapshot job: per-venue depth saved hourly for a 50-token watchlist from day 1 | 24 h of snapshots with no gap over 2 h |

## Layout

- `src/lib/coingecko/`: API client (rate-limited, server-only), ticker paging, response types.
- `src/lib/method/`: pure functions for the method (classify, venues, trust, dependence, knock-out) with tests beside them.
- `src/app/token/[id]/`: token page. `src/db/schema.ts`: Drizzle tables for the snapshot job.
- `scripts/record-fixtures.ts`: records real responses into `fixtures/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
