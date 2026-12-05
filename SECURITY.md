# Security

## Supported versions

Only the live app (https://last-venue-standing.jnew008538.workers.dev) and the `main` branch are supported.

## Reporting a vulnerability

Report it privately through GitHub: https://github.com/jnew00/underkeel/security/advisories/new. Please don't open a public issue.

Include what you found, how to reproduce it, and what it exposes. You'll get a reply within a few days, and a fix or a decision once the report is confirmed.

## Secret scanners

`fixtures/` holds recorded CoinGecko and Jupiter responses. Generic secret scanners flag the Solana mint and pool addresses in them (Jupiter's `ammKey` and `tokenMint`) as high-entropy keys; they are public chain addresses. Commits before 5 Dec 2026 also hold Orca trade links (`tokenIn=<mint>&tokenOut=<mint>`) and other chains' contract addresses, flagged for the same reason. The gitleaks run in CI uses the repo's `.gitleaks.toml`, which allows address-shaped values under `fixtures/` and nothing else.

## Scope

The CoinGecko API key is a Worker secret and is never sent to the browser. A report that shows a way to read it, or to spend its quota past the per-IP limits, is in scope.
