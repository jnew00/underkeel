# Scope: the 3-minute demo, and selling from the wallet page

8 Dec 2026. Submission 14 Dec. Two items from the judging review:
- the demo story (Design and demo)
- a write path on Solana (Solana integration)

The PRD already lists the second as R15, P2: "A Blink that swaps out of a position through Jupiter". This scope makes R15 an in-app sale and leaves the Blink until after the submission.

Codex reviewed the first draft on 8 Dec. Its blockers are taken up below:
- double sale on an unclear result
- checking the bytes that reach the wallet
- the account's lifecycle
- expiry before the wallet prompt

## 1. Sell from the wallet page (R15)

### Goal

A holder who has connected their wallet can sell a holding to USDC from its row on the wallet page. The sale goes through Jupiter and is signed in their own wallet. Underkeel already says what a holding returns (the "Sells for" quote) and links out to jup.ag. This makes that answer the action, on the same page.

**Ship gate, 11 Dec:** a real sale from Jason's wallet on the deployed site returns Success. If it does not, the feature stays off and the jup.ag link stays as it is.

### What exists

- **`src/web/wallets.ts`:**
  - Wallet Standard discovery and `standard:connect`, with no library.
  - `connectAddress` returns the address and drops the wallet and account. `WalletInput` then navigates to `/wallet/<address>`.
- **`src/web/sellNow.ts`:** browser Jupiter quotes.
  - `useSellNow` quotes each holding's whole balance on V1 `/swap/v1/quote`, keyless.
  - When the whole balance has no route, it tries 10%, then 1%.
  - It sleeps 2.1 s after each call.
  - `useSaleQuote` has a separate module-level gate (`spaced`, `nextCall`).
  - The two schedulers share one per-IP keyless limit.
- **`src/web/WalletPage.tsx`:**
  - Each row links to `https://jup.ag/swap?sell=<mint>&buy=USDC`.
  - `SellNowLine` says what the holdings are worth at CoinGecko's prices and what they return on Jupiter.
- **The CSP:** `connect-src` already allows `https://api.jup.ag`.

### Jupiter API

From developers.jup.ag, and a live probe on 8 Dec.

- **Endpoints:** Swap API V2, `GET https://api.jup.ag/swap/v2/order` and `POST https://api.jup.ag/swap/v2/execute`. This is the former Ultra API.
- **Live probe on 8 Dec:** keyless, 1 JUP to USDC, `taker` = the fixture wallet, `Origin: https://underkeel.inceptyon.io`.
  - `/order` answered 200 with `mode` "ultra", `router` "metis" and a v0 transaction of 880 bytes with 1 required signature.
  - `signatureFeePayer` was the taker, and `slippageBps` 50, `feeBps` 10, `gasless` false.
  - CORS allows our origin on `/order` and on the `/execute` preflight (POST, `content-type`).
  - `x-ratelimit-remaining` and `x-ratelimit-reset` are exposed to the page.
- **`/order`:**
  - Required: `inputMint`, `outputMint`, `amount`, `taker`.
  - Returns `inAmount`, `outAmount`, `otherAmountThreshold`, `slippageBps`, `priceImpact`, `feeBps`, `signatureFeePayer`, `signatureFeeLamports`, `prioritizationFeeLamports`, `rentFeeLamports`, `router`, `transaction` (base64), `lastValidBlockHeight`, `expireAt` (RFQ), `gasless`, `requestId`, `errorCode` and `errorMessage`.
  - `transaction` is `""` with an `errorCode` when there is a price but no transaction could be built.
- **`/execute`:**
  - Takes `{ signedTransaction, requestId, lastValidBlockHeight? }`.
  - Jupiter lands the transaction and returns `status` ("Success" or "Failed"), `signature`, `code` (0 is success), `totalInputAmount`, `totalOutputAmount`, `inputAmountResult`, `outputAmountResult` and `error`.
  - No Solana RPC is needed in the browser.
- **Fees:** Jupiter's platform fee is in the order: 10 bps for most tokens, 2 bps SOL to stable, 50 bps for tokens under 24 h old. Underkeel adds no fee.

### Flow

1. **Connection.**
   - `wallets.ts` keeps the wallet-provided `{ wallet, account }` object and exposes it through `useConnected()`.
   - Selling needs four things, and the Sell button does not appear without them:
     - the account's `chains` include `solana:mainnet`
     - the account's `features` include `solana:signTransaction`
     - the feature's `supportedTransactionVersions` include `0`
     - the account's address equals the page's address
   - On `standard:events` `change`, the object is replaced even when the address is the same, and any open review is dropped.
   - After a reload there is no account object. The page offers "Connect <wallet> to sell from this wallet", which calls `standard:connect` again; a wallet that already trusts the site answers without a prompt. Watching someone else's wallet shows no Sell button.

2. **One size per row.** No presets.
   - The size is the exact raw amount that got the row's "Sells for" quote: the whole balance, or the 10% or 1% part when the whole had no route.
   - It is labelled "the whole holding" or "10% of it". The wallet report carries no decimals, and these labels need none.
   - No button on USDC, which is the output, or on a `none` or `failed` quote.

3. **Review panel.** It opens inline under the row, with no modal. It makes one `/order` call with `taker` set to the connected address, at the head of the shared gate (see Rate limit). It shows:
   - the size
   - you receive about `outAmount` USDC, and at least `otherAmountThreshold` if it lands, at `slippageBps`
   - price impact
   - Jupiter's fee (`feeBps`)
   - network fees and rent in SOL, from `signatureFeeLamports`, `prioritizationFeeLamports` and `rentFeeLamports`
   - the result against the same share of the holding's CoinGecko value, marked past the "Sells for" 25% line

   A countdown gives the order 30 seconds. When it ends, the order is fetched again before a signature can be asked for. A size change, cancel or account change aborts the order in flight. A response that arrives late is dropped, because it carries a request token.

   The panel carries one line: "Built and sent by Jupiter, signed in your wallet. Underkeel never holds funds or keys, and adds no fee."

4. **Checks on the order, before the wallet sees it.** These are pure functions, tested. If any check fails, the panel shows the reason and the jup.ag link, and no sign button.
   - **JSON checks:**
     - `inputMint`, `outputMint` and `inAmount` equal what was asked
     - `transaction` and `requestId` are non-empty
     - there is no `errorCode`
     - `0 < otherAmountThreshold ≤ outAmount`
   - **Byte checks.** A small v0 decoder (`src/lib/solanaTx.ts`) reads the signature count, the `0x80` version prefix, the message header and the static account keys. It needs a base58 encoder, about 15 lines, and no dependency.
     - It requires `numRequiredSignatures` = 1, with the taker as the first static key (the fee payer). For this release the taker must be the only signer and the fee payer.
     - That rules out JupiterZ (RFQ) and gasless orders, whose payer or second signer is not the user. Pass `excludeRouters=jupiterz` so Jupiter does not offer RFQ. This sets `mode` to "manual", which is accepted.
     - A gasless order that still comes back is refused with the jup.ag link.
   - **What the checks do not cover.** They check who signs and pays. They do not check the recipient or the minimum output, which would need route-specific instruction decoding. That trust in Jupiter is stated in the panel line above. The panel does not promise that the wallet simulates the transaction.

5. **Sign.**
   - Call `solana:signTransaction` with one input, `{ account, transaction: bytes, chain: "solana:mainnet" }`, and take the first result's `signedTransaction`.
   - Use signTransaction rather than signAndSendTransaction, because `/execute` lands the transaction.
   - When the wallet returns:
     - check again that the account is unchanged and the order has not expired
     - check that the message bytes equal the reviewed bytes (unverified: whether Phantom alters a transaction under signTransaction; the smoke test answers it)
     - base64-encode the signed transaction

> Steps 6 and 7 below were the plan before review. What was built differs (localStorage, Web Locks, no re-posting, settling from the chain): see the R15 note in AGENTS.md.

6. **One sale at a time.** A synchronous lock is taken on the Sign click and held until a final outcome.
   - The first signature, which is the taker's, is the transaction ID. It is known before the POST.
   - The signed transaction, `requestId`, `lastValidBlockHeight`, signature and signing time are written to `sessionStorage`, keyed by mint, before `/execute`.

7. **Execute.** POST `{ signedTransaction, requestId, lastValidBlockHeight }`. The outcome:

   | Outcome | What the row shows | Next step |
   | --- | --- | --- |
   | "Success" | "Sold <size> for $<`totalOutputAmount`> USDC" and a Solscan link | That row's cached quote is dropped |
   | "Failed" with a final code | Jupiter's `error` | "Get a new quote" |
   | Timeout, network error, or an unknown status or code | "Confirmation pending" and the Solscan link for the known signature | "Check again" re-posts the same signed transaction. It has the same signature, so it cannot land twice; Jupiter's handling of a repeat is unverified. |

   - **While pending:** no new quote is offered until two minutes after signing. The blockhash has then expired, so the first transaction can no longer land. The panel says to check the Solscan link before selling again.
   - **On reload:** a pending entry in `sessionStorage` restores this state for the row.

8. **After a sale.** Holdings are not fetched again: CoinGecko balances lag, and the report is cached 60 s. The row stays "Sold" until the page is reloaded.

### Rate limit

- One gate in `sellNow.ts` for every browser GET to Jupiter. That covers `useSellNow` (retries and the 10% and 1% probes included), `useSaleQuote` and `/order`.
- Each dispatch checks cancellation and priority. An order waiting goes at the next allowed slot, ahead of background quotes. Background quotes resume once the order call settles, even with the panel open.
- On a 429, wait until `x-ratelimit-reset` when it is present. Otherwise back off for a bounded time, as now.
- `/execute` has its own bucket and skips the gate.
- The gate covers one tab; the keyless limit is per IP.

### Files

- `src/lib/jupiter.ts`:
  - `JUPITER_ORDER_URL` and `JUPITER_EXECUTE_URL`
  - order and execute types
  - `checkOrder(order, asked)`
  - `executeOutcome(response)`, which returns success, failed or pending
- `src/lib/solanaTx.ts`: a minimal v0 envelope decoder, base64 and base58 helpers, and `messageBytes(tx)`.
- `src/web/wallets.ts`: keep the connected wallet and account, `useConnected`, the capability checks and `signTransaction(bytes)`.
- `src/web/sellNow.ts`: the shared gate with priority, `placeOrder` and `executeOrder`.
- `src/web/WalletPage.tsx`: the Sell button, the review panel, and the pending and sold states. `WalletInput` uses the kept connection.
- `src/web/styles.css`: the panel, in the existing row and `whatif` styles.
- `scripts/record-jupiter-fixtures.ts`: record one `/order` response for a wallet Jason controls into `fixtures/jupiter/order/`. The transaction is unsigned and harmless to commit, but run the fixture through the gitleaks hook; the GitGuardian memory notes Jupiter fixture hits.
- **Tests:**
  - `src/lib/jupiter.test.ts`: `checkOrder` on the recorded response — accepted, then rejected for a changed mint, a changed amount, an empty transaction, an `errorCode`, and a minimum above the expected output. `executeOutcome` on Success, Failed and unknown.
  - `src/lib/solanaTx.test.ts`: decode the recorded transaction — payer, signer count, message bytes.
- **Docs:**
  - PRD: R15 becomes in-app sell.
  - README: the Wallet line, plus one paragraph on Solana use.
  - AGENTS.md: a method note.
  - SECURITY.md: the app passes Jupiter's transactions to the wallet after checking signer and payer, and never sees keys.

### Order of work

1. Done 8 Dec: a probe of keyless `/order` and CORS on our origin.
2. Done 8 Dec: `solanaTx.ts` and `checkOrder`, with tests on a recorded order.
3. Done 8 Dec: the wallet lifecycle, the gate, the panel (`src/web/Sale.tsx`), sign, execute and the pending state.
4. Done 8 Dec: a Playwright pass with a stub Wallet Standard wallet, real Jupiter orders and a stubbed `/execute`, all passing. It covers:
   - the button shows only for the connected address with the right capabilities
   - a double click places one sale
   - a late order response is dropped
   - an account change during signing stops the sale
   - a rejected signature returns to the panel
   - Failed and pending outcomes
5. Deploy and smoke test: Jason runs it in Phantom with a $5 to $10 holding, on the live site. It passes when the sale returns Success and the Solscan link shows it. Check by 11 Dec.

### Out of scope

- **A Blink (Solana Action).** Not for this submission.
  - Unsigned Actions can have their payer and blockhash rewritten by the client, and clients refuse a transaction that needs another signature. It would need its own transaction contract, server routes and a fallback.
  - Without Dialect registration it renders only on dial.to (unverified).
  - Revisit after 14 Dec.
- **Selling over several days (Jupiter DCA).** Trigger v2 needs an API key, a wallet-signed JWT and a Privy vault.
- **Choosing a sale size, and showing token amounts.** That needs decimals in the wallet report.
- **RFQ and gasless orders.** Refused for now, with the jup.ag link.
- **Re-fetching balances after a sale.**
- **A sell button on the token page's exit plan.**

### Estimate

About a day and a half, with the decoder, the lock and the pending state. The Blink is cut.

## 2. The 3-minute demo

### Goal

One thread a judge can retell: one holding, from what it's worth to what it returns, why, what happens without the pool it relies on, and selling it. Codex's review cut the first draft's market scatter, MCP clip and separate method slide, because each switched away from that holding.

### Script

| Time | Scene | Page | Says | Criterion |
| --- | --- | --- | --- | --- |
| 0:00-0:40 | One holding | `/wallet/<demo address>` | This wallet holds $X of TOKEN at CoinGecko's price. Sold now through Jupiter it returns $Y. Can the holder get out, and what if the pool it trades on goes away? | Usefulness, Solana (on-chain balances, Jupiter) |
| 0:40-1:40 | Why | The row's token page (`?sell=&held=`) | Today's Jupiter quote for the sale first. Then where the depth within 2% sits: the venue strip, one pool measured through Jupiter against CoinGecko's figure (DEX depth is 2% of reserve, about 4× a pool's real depth, so Underkeel re-measures it). Knock out that pool, pinned with `?ko=`, because the "largest venue" preset can pick an exchange: depth left, whether the sale fits, days to sell. The 14-day history if it shows a drop. | CoinGecko data, Design |
| 1:40-2:30 | Sell | Jason's wallet, connected | "Same token, my own wallet." Sell → review (at least $X USDC, fees) → sign in Phantom → Success → Solscan. If the sale missed the 11 Dec gate: size a smaller exit on the slider, open Jupiter from the row. | Solana integration |
| 2:30-3:00 | Run it | README on GitHub, then the live URL | Live, no login, open source; tests on recorded responses; "Data by Coingecko API". One line: the leaderboard ranks the 100 largest Solana tokens the same way, and agents can call it over MCP. | Execution |

### Prep

Figures change hourly, so record on one day and check the narration against the screen.

- **Wallet and token, picked together.**
  - The token is on the watchlist, so it has history.
  - It has a measured Solana pool that holds most of its pool depth.
  - Its depth is thin enough for the position to matter.
  - Jason can hold $5-10 of it for the sell scene, with a little SOL for fees.
  - The demo wallet is a public wallet with a large position in it. Candidates come from CoinGecko's top-holders endpoint, at 1 call per token; checking each candidate wallet costs 70-90 calls.
  - Write the wallet, token and pool into the script, so the scenes can be shot again.
- **The "Sells for" quotes come in one every 2.1 s.** Cut that wait in the edit.
- **Clean clone.** Before recording, run the README's steps from a clean clone, check that a fresh-D1 token page loads, then commit, push and make the repo public.

### App changes the story needs

Only the in-app sale. Check during prep:
- the knock-out by `?ko=` on the chosen pool
- the measured-pool line on the token page
- legibility at 1080p

### Risks

- **Jargon:** "counted", "quoted", "idle" and "dependence score" are not said aloud. The narration says "sell depth within 2%", "depth left" and "days to sell".
- **Live data:** a scene can fail on the day, for example Jupiter returning no route or a pool going missing. Record each scene separately and keep takes.
