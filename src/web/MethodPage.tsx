import { useEffect, useState } from "react";
import { COIN_ID, type TokenReport } from "../lib/api.ts";
import { pct, times, usd, utc } from "../lib/format.ts";
import { TARGET_SHORTFALL } from "../lib/method/crosscheck.ts";
import { headline } from "../lib/method/headline.ts";
import { saleRatio } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { MAX_DAYS_OF_TRADING } from "../lib/method/turnover.ts";
import { venuesInView, type Venue, type VenueMap } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { Link } from "./router.tsx";

// The five tokens of the hand check (scripts/hand-check.py, src/lib/method/handcheck.test.ts).
const EXAMPLES = ["kamino", "pyth-network", "raydium", "dogwifcoin", "binance-staked-sol"];
const CP = `${(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}%`;
const DEX = `${DEX_DEPTH_SHARE_OF_RESERVE * 100}%`;

/** R16: the site's terms, in the words the pages use. */
const GLOSSARY: [string, string][] = [
  ["Sell depth, or depth", "The dollars of a token you can sell before the price falls 2%."],
  ["Why 2%", "CoinGecko reports one depth for every venue: the dollars that move its price 2%. It publishes no other distance, so we show none."],
  ["Venue", "An exchange, or one Solana pool."],
  ["Solana pool", "Funds locked in a program on Solana that anyone can trade against."],
  ["Quoted", "Depth as CoinGecko quotes it."],
  ["Counted", "Depth after our checks: what a holder can count on."],
  ["Measured", "A pool's depth found by asking Jupiter for sale quotes through that pool alone."],
  ["Estimated", "A pool's depth worked out from the funds in it, when no Jupiter quote is recent."],
  ["Active exchange", "One that trades at least its quoted depth in a day. Its depth is counted."],
  ["Idle exchange", "One whose quoted depth is more than a day of its own trading. Its depth is not counted."],
  ["Days of trading", "An exchange's quoted depth ÷ its last 24 hours of trading."],
  ["Dependence", "The largest venue's share of counted depth, as a score from 0 to 100."],
  ["Knock out, stress test", "Remove a venue to see what is left without it."],
  ["Land and water", "In the charts, blue is depth you can sell into; buff is depth removed by the stress test."],
  ["Exit plan", "A sale set against Solana pools, where a wallet sells, then every counted venue, and what is left without the largest venue: the share of depth it uses and the days it takes."],
  ["Days to sell", "Sale ÷ (10% × the route's last 24 hours of trading): how long the sale takes if it is a tenth of each day's trading."],
  ["Against depth", "The sale as a share of a route's depth within 2%, or, past 100%, a multiple of it."],
  ["Sell now", "On the wallet page, a live Jupiter quote for selling a whole holding, in USDC, beside its value at CoinGecko's price."],
  ["Write-off", "A holding whose Jupiter quote is under 10% of its value, or that has no route even for 1% of it."],
  ["No coin page", "A token CoinGecko does not list as a coin. It has no exchange data, so its depth is estimated from its Solana pools alone."],
  ["Thinnest hour", "The lowest counted depth in any hour of the depth history."],
  ["Gone", "In the depth history, a venue holding 1% or more of quoted depth that is missing from two hourly snapshots in a row."],
];

export function MethodPage({ search }: { search: URLSearchParams }) {
  const asked = search.get("token") ?? "";
  const id = COIN_ID.test(asked) ? asked : EXAMPLES[0];
  return (
    <div className="sheet solo">
      <h1 className="cartouche">Help</h1>
      <div className="method-grid">
        <div className="method-text">
          <p>
            Underkeel shows how much of a Solana token you can actually sell before the price falls 2%, how long a position
            takes to sell, where that depth sits, and what is left if one venue goes away. A sounding is a depth measured
            before a ship commits to a channel. Every figure comes from CoinGecko&apos;s API, except the pool
            check, which uses Jupiter quotes.
          </p>

          <h2 id="glossary">Words used on this site</h2>
          <dl className="glossary">
            {GLOSSARY.map(([term, meaning]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>

          <h2>1. Sell depth per venue</h2>
          <p>
            CoinGecko&apos;s coin tickers endpoint gives, for each market where the token trades, the US dollars it takes to
            push the price down 2% (<code>cost_to_move_down_usd</code>, or <code>cost_to_move_up_usd</code> when the token is
            the quote asset of the pair). Every page of markets is read. Markets marked stale or anomalous, markets on other
            chains&apos; DEXs and markets with no depth figure are left out of every total and listed under &quot;Markets left
            out&quot; on the token page.
          </p>
          <p>
            An exchange&apos;s depth is the sum over its markets for the token. Each Solana DEX market is a pool and is listed
            on its own. CoinGecko gives no pool address for these markets, so each is matched to an onchain pool by its two
            tokens and by the funds in it; a pool that cannot be matched is marked &quot;pool not identified&quot;.
          </p>

          <h2>2. Quoted and counted depth</h2>
          <p>
            Quoted depth is every venue at CoinGecko&apos;s figure. Counted depth, the default, is what a holder can count on:
          </p>
          <ul>
            <li>
              Solana pools at the depth we measured through Jupiter, or estimated from the funds in the pool (next section).
            </li>
            <li>
              Exchanges as CoinGecko quotes them, when the exchange is active: it traded at least its quoted depth in the last
              24 hours. An exchange whose quoted depth is more than {MAX_DAYS_OF_TRADING} day of its own trading, or that had
              no trading, is idle and left out. Its &quot;days of trading&quot; (quoted depth ÷ 24h volume) is shown beside
              it. CoinGecko returns no trust score for these markets, so trading is the only test.
            </li>
          </ul>
          <p>
            The token page lists quoted depth, then takes off idle exchanges and the pool recheck to reach counted depth, so
            every dollar between the two is accounted for.
          </p>

          <h2>3. Solana pool depth</h2>
          <p>
            CoinGecko quotes every Solana pool&apos;s depth as {DEX} of the funds in the pool, whatever the pool type. In a
            constant-product pool, selling <var>d</var> into a token balance <var>x</var> moves the price by (<var>x</var> ÷
            (<var>x</var> + <var>d</var>))². A 2% fall takes <var>d</var> = <var>x</var> × (1 ÷ √0.98 − 1), about 1.02% of{" "}
            <var>x</var>, and <var>x</var> is half the funds: so the depth is {CP} of the funds, about a quarter of
            CoinGecko&apos;s figure.
          </p>
          <p>
            Each hour the three largest pools of four seed tokens are quoted on Jupiter, routed through that one pool only, so
            each of the 20 seed tokens is checked every five hours. A $20 sale gives the reference rate. A search then finds
            the sale whose average rate is {(TARGET_SHORTFALL * 100).toFixed(2)}% below it, which is the sale that moves a
            constant-product pool 2%. The search stops within 5% of that target or gives up after seven quotes.
          </p>
          <p>
            A pool checked in the last 48 hours counts CoinGecko&apos;s current figure times the Jupiter ÷ CoinGecko ratio at
            the check (&quot;measured&quot;). Any other pool counts {CP} of its funds (&quot;estimated&quot;). The estimate
            understates concentrated-liquidity pools (Orca Whirlpool, Raydium CLMM, Meteora DLMM), which can hold several
            times that near the price, and overstates a pool whose funds are mostly the token itself. The token page lists CoinGecko&apos;s figure, Jupiter&apos;s and the estimate for every
            checked pool, and marks pools where CoinGecko and Jupiter are more than 25% apart.
          </p>

          <h2>4. Dependence and the stress test</h2>
          <p>
            Total depth <var>T</var> is the sum over venues; a venue&apos;s share is its depth ÷ <var>T</var>. Knocking out
            venues leaves <var>S</var> = <var>T</var> − their depth, and loses 1 − <var>S</var> ÷ <var>T</var> of it.
          </p>
          <p>
            Dependence is 100 × the largest venue&apos;s share of counted depth: under 35 is spread, 35 to 65 concentrated,
            over 65 single-venue. The sum of squared shares is a second measure of concentration: 1 for a single venue, 1 ÷{" "}
            <var>n</var> for <var>n</var> equal venues.
          </p>

          <h2>5. Exit plan</h2>
          <p>
            A sale <var>X</var> is set against three routes out: Solana pools alone (what a wallet reaches with no
            exchange account), every counted venue, and what is left without the knocked-out venues (or the largest, when
            none is knocked out). <var>X</var> ÷ the route&apos;s depth is the share of that depth the sale would use. Above
            1, the sale is larger than the depth and the table gives no price: beyond 2% the order books are not known.
          </p>
          <p>
            Whether the sale fits is judged on the Solana pools. A wallet sells there, and the Jupiter quote under the plan
            is routed there, so the two measure the same thing. Depth on exchanges is real for a holder with an account on each one, and the
            plan gives the sale against it in a second line. A knocked-out pool is taken out of the pools route as well.
          </p>
          <p>
            Most pool depths are estimates, and Jupiter routes through pools CoinGecko&apos;s markets do not list. So the
            quote decides. A sale that moves a pool&apos;s price 2% returns about {(TARGET_SHORTFALL * 100).toFixed(1)}% less
            than the price (the same target as the pool check). When the pool figure says the sale does not fit but the
            quote returns at least that much, the page says the sale sells within 2% of the price and that our pool figure
            is low for the token. When the pool figure says it fits but the quote returns less, the page says that too. The
            wallet does the same for a holding larger than its pool depth: if its quote is that close to its value, the row
            is not marked. The quote is for the pools as they are, so it overrides nothing once a pool is knocked out, and
            it says nothing about losing the largest pool.
          </p>
          <p>
            The sale is set with a slider from $1 to $10M on a log scale. Its track is water up to the pools&apos; depth
            within 2% and land past it; that depth, and the holding you came from on the wallet page, are marked on it.
          </p>
          <p>
            Under the plan is one live Jupiter quote for the sale, asked from your browser. We first quote buying $20 of the
            token and selling that back, which gives the price a small sale gets; the sale is then that many tokens
            for each dollar, and the quote is what it returns in USDC. The gap is what the size costs. It is a measurement,
            not an estimate, and it covers Solana pools only: an exchange&apos;s book is not in it. When Jupiter has no
            route at that size, the page says so and gives no figure.
          </p>
          <p>
            Days to sell is <var>X</var> ÷ (10% × <var>V</var>), where <var>V</var> is the route&apos;s last 24 hours of
            trading. A tenth of a day&apos;s trading is a common limit for selling without becoming the market. It rests on
            one day of trading as the venues report it, so it is a guide to the order of size: a day, a week, a year.
          </p>

          <h2>6. Wallet</h2>
          <p>
            Each holding is set against the Solana pools of its token, as the exit plan&apos;s first route is: value ÷ pool
            depth, and days at 10% of the pools&apos; trading. Its value is then divided by the depth left without the
            largest pool. Above 1×, the position is bigger than what could be sold within 2% of the price if that pool lost
            its liquidity, and the row is flagged. Depth on exchanges is shown under the pool depth and is not in the
            ratios: selling there needs an account on each exchange.
          </p>
          <p>
            Sell now is one live Jupiter quote for the whole holding, routed any way Jupiter chooses, in USDC. It is the one
            price figure on the site, and it is a quote, not an estimate: what the sale would return at that moment, before
            network fees. It is asked from your browser, one holding about every two seconds. A quote more than 25%
            under the holding&apos;s value is marked. When the whole holding has no route, a tenth and then a hundredth of it are
            quoted, to tell a position too large for the pools from a token nobody buys. A write-off returns under 10% of its
            value, or has no route even for 1% of it. Value is
            the balance at CoinGecko&apos;s price, so small differences either way are the two price sources disagreeing.
          </p>

          <h2>7. Tokens with no coin page</h2>
          <p>
            Most small Solana tokens are not coins on CoinGecko, so they have no exchange tickers. For these we read the
            token&apos;s Solana pools from CoinGecko&apos;s onchain data and keep those against SOL, USDC or USDT that hold a
            reserve: a reserve priced in another thin token says nothing about what a sale returns. Each pool&apos;s quoted
            depth is 2% of its reserve, the figure CoinGecko&apos;s tickers carry for pools, and its counted depth is the
            estimate, 0.51% of reserve. None is measured through Jupiter. On the wallet page the sell-now quote is the check.
          </p>

          <h2>8. Leaderboard</h2>
          <p>
            The 100 largest Solana tokens by market cap, ranked by counted depth ÷ market cap, least first: the tokens whose
            market cap is furthest from what can be sold. Rows marked &quot;est.&quot; take most of their depth from pool reserves
            that Jupiter has not yet measured. The second ranking is dependence on one venue.
          </p>

          <h2>What the numbers do not capture</h2>
          <ul>
            <li>Depth within 2% is the depth displayed at the time, not guaranteed execution: orders can be pulled.</li>
            <li>
              The stress test is a static what-if. If a venue went away, some liquidity would move to the others and some
              arbitrage links would break.
            </li>
            <li>
              Exchange depth is the exchange&apos;s own figure through its API. Being active shows the book is not much
              larger than the exchange&apos;s trading; it does not prove the orders are real.
            </li>
            <li>
              Pool estimates understate concentrated-liquidity pools and overstate pools whose funds are mostly the token
              itself. Jupiter checks cover the three largest pools of the 20
              seed tokens and the leaderboard&apos;s 100, each about every 13 hours; other tokens are estimated.
            </li>
            <li>CoinGecko refreshes markets about every 60 seconds, and this site keeps an answer for 60 seconds.</li>
          </ul>

          <h2>Data</h2>
          <ul>
            <li>
              CoinGecko: <code>/coins/{"{id}"}/tickers?depth=true</code> for venue depth,{" "}
              <code>/onchain/networks/solana/tokens/{"{mint}"}/pools</code> for pools and their funds,{" "}
              <code>/onchain/wallets/{"{address}"}/balances</code> for holdings, and <code>/search</code>,{" "}
              <code>/coins/list</code> and <code>/onchain/networks/solana/tokens/{"{mint}"}/info</code> to find a token.
            </li>
            <li>
              Jupiter: <code>/swap/v1/quote</code>, direct routes on the pool&apos;s DEX only, for the pool check; any
              route, to USDC, for the wallet&apos;s sell-now quotes.
            </li>
          </ul>
        </div>
        <aside className="method-example" aria-label="Worked example">
          <h2>Worked example on live data</h2>
          <div className="toggle picker-toggle" role="group" aria-label="Worked example token">
            {EXAMPLES.map((t) => (
              <Link key={t} to={`/help?token=${t}`} aria-current={t === id ? "true" : undefined}>
                {t}
              </Link>
            ))}
          </div>
          <WorkedExample key={id} id={id} />
        </aside>
      </div>
    </div>
  );
}

type Load = { state: "loading" } | { state: "done"; report: TokenReport } | { state: "failed" };

function WorkedExample({ id }: { id: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/token/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TokenReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [id]);

  if (load.state === "loading") return <p className="worked">Loading {id}…</p>;
  if (load.state === "failed" || !load.report.ok) return <p>Could not load {id} for the worked example.</p>;
  return <Steps map={load.report.map} fetchedAt={load.report.fetchedAt} />;
}

function Steps({ map, fetchedAt }: { map: VenueMap; fetchedAt: string }) {
  const h = headline(map, "counted");
  const venues = venuesInView(map, "counted");
  if (!h.top || !h.dependence) return <p>No venue for {map.name} passes our checks, so there is no counted depth to work through.</p>;
  const top = h.top;
  const p = h.parts;
  const pool = venues.find((v) => v.type === "solana_pool");
  const idle = h.idle[0];
  return (
    <div className="worked">
      <p>
        {map.name}, from CoinGecko data read {map.dataAsOf ? utc(map.dataAsOf) : "at an unknown time"} (fetched{" "}
        {utc(fetchedAt)}).
      </p>
      <ol>
        <li>
          CoinGecko quotes {usd(h.quotedUsd)} across {map.venues.length} venues.
          {p.idleCount > 0 && (
            <>
              {" "}
              {p.idleCount} idle {p.idleCount === 1 ? "exchange" : "exchanges"} with {usd(p.idleUsd)} {p.idleCount === 1 ? "is" : "are"} left
              out
              {idle?.depthToVolume != null && (
                <>
                  {" "}
                  (the largest, {idle.name}, quotes {usd(idle.sellDepthUsd)} against {usd(idle.volumeUsd)} of 24h trading:{" "}
                  {daysOf(idle.depthToVolume)})
                </>
              )}
              .
            </>
          )}
        </li>
        {pool && <li>{poolStep(pool)}</li>}
        <li>
          Counted depth <var>T</var> = {usd(h.quotedUsd)}
          {p.idleCount > 0 && <> − {usd(p.idleUsd)}</>}
          {Math.round(p.poolCutUsd) !== 0 && (
            <>
              {" "}
              {p.poolCutUsd > 0 ? "−" : "+"} {usd(Math.abs(p.poolCutUsd))} (pools rechecked)
            </>
          )}{" "}
          = {usd(h.totalUsd)}.
        </li>
        <li>
          The largest is {top.name} with {usd(top.sellDepthUsd)}. Dependence = 100 × {usd(top.sellDepthUsd)} ÷{" "}
          {usd(h.totalUsd)} = <strong>{h.dependence.score.toFixed(1)}</strong>, {h.dependence.label}. Sum of squared shares{" "}
          {h.dependence.hhi.toFixed(3)}.
        </li>
        <li>
          Knock out {top.name}: <var>S</var> = {usd(h.totalUsd)} − {usd(top.sellDepthUsd)} = {usd(h.survivingUsd)}, so{" "}
          {pct(h.dependence.topShare)} is lost.
        </li>
        {[10_000, 100_000].map((x) => (
          <li key={x}>{saleStep(x, h.survivingUsd)}</li>
        ))}
      </ol>
      <p>
        <Link to={`/token/${map.coinId}?ko=${encodeURIComponent(top.id)}`}>Same figures on the token page</Link>.
      </p>
      <Attribution />
    </div>
  );
}

const daysOf = (r: number) => `${times(r).slice(0, -1)} ${r === 1 ? "day" : "days"} of trading`;

function saleStep(x: number, s: number) {
  const r = saleRatio(x, s);
  if (r === null) return `Selling ${usd(x)}: no depth left.`;
  if (r <= 1) return `Selling ${usd(x)}: ${usd(x)} ÷ ${usd(s)} = ${r.toFixed(3)}, so the sale uses ${pct(r)} of the depth left.`;
  return `Selling ${usd(x)}: ${usd(x)} ÷ ${usd(s)} = ${times(r)} the depth left; no price.`;
}

function poolStep(v: Venue) {
  const quoted = usd(v.quotedDepthUsd ?? v.sellDepthUsd);
  if (v.depthSource === "measured" && v.check) {
    const ratio = v.check.jupiterUsd / v.check.reportedUsd;
    return `Largest pool, ${v.name}: CoinGecko quotes ${quoted}. Jupiter measured ${usd(v.check.jupiterUsd)} against CoinGecko's ${usd(v.check.reportedUsd)} at ${utc(v.check.checkedAt)}, a ratio of ${ratio.toFixed(3)}, so it counts ${quoted} × ${ratio.toFixed(3)} = ${usd(v.sellDepthUsd)}.`;
  }
  const funds = v.pool?.reserveUsd;
  return funds != null
    ? `Largest pool, ${v.name}: CoinGecko quotes ${quoted}, ${DEX} of the ${usd(funds)} in the pool. Not measured on Jupiter, so it counts ${CP} × ${usd(funds)} = ${usd(v.sellDepthUsd)}.`
    : `Largest pool, ${v.name}: CoinGecko quotes ${quoted}; no pool matched, so it counts ${quoted} × ${CP} ÷ ${DEX} = ${usd(v.sellDepthUsd)}.`;
}
