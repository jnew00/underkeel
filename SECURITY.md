# Security

## Supported versions

Only the live app (https://underkeel.inceptyon.io) and the `main` branch are supported.

## Reporting a vulnerability

Report it privately through GitHub: https://github.com/jnew00/underkeel/security/advisories/new. Please don't open a public issue.

Include what you found, how to reproduce it, and what it exposes. You'll get a reply within a few days, and a fix or a decision once the report is confirmed.

## Selling from the wallet page

The wallet page can sell a holding through Jupiter when the visitor has connected the wallet that holds it. Jupiter builds the transaction; the page passes it to the wallet only when Jupiter's order names the mint and amount asked, its minimum matches its slippage, and the decoded transaction has the holder as its only signer and fee payer and no durable nonce, and only the visitor's wallet signs it. The page cannot check the swap's instructions themselves, so the sale trusts Jupiter's route, and the review panel says so. The wallet's signature is checked against the holder's key. What is sent is the reviewed message with that signature, or, when the wallet changed it, what the wallet signed, but only if every change is one Phantom makes for its own checks: Lighthouse assertions and compute budget instructions with no higher priority fee, with the reviewed instructions, signers, fee payer and blockhash unchanged and no account made writable (`walletChange` in `src/lib/solanaTx.ts`). Anything else is named on the page and nothing is sent. A signed sale is kept in the browser's localStorage (the signed transaction, not a key) until the chain settles it. Connecting a wallet gives the page the address and nothing else: each sale is one transaction the visitor approves in the wallet.

## Secret scanners

`fixtures/` holds recorded CoinGecko and Jupiter responses. Generic secret scanners flag the Solana mint and pool addresses in them (Jupiter's `ammKey` and `tokenMint`) as high-entropy keys; they are public chain addresses. Commits before 5 Dec 2026 also hold Orca trade links (`tokenIn=<mint>&tokenOut=<mint>`) and other chains' contract addresses, flagged for the same reason. The gitleaks run in CI uses the repo's `.gitleaks.toml`, which allows address-shaped values under `fixtures/` and nothing else.

## Scope

The CoinGecko API key is a Worker secret and is never sent to the browser. A report that shows a way to read it, or to spend its quota past the per-IP limits, is in scope.
