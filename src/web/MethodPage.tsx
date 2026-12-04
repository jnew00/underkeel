import { useEffect, useState } from "react";
import { COIN_ID, type TokenReport } from "../lib/api.ts";
import { pct, usd, utc } from "../lib/format.ts";
import { TARGET_SHORTFALL } from "../lib/method/crosscheck.ts";
import { headline } from "../lib/method/headline.ts";
import { costToSell } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE, DEX_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { MAX_DEPTH_TO_VOLUME } from "../lib/method/trust.ts";
import { venuesInView, type Venue, type VenueMap } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { Link } from "./router.tsx";

// The five tokens of the hand check (scripts/hand-check.py, src/lib/method/handcheck.test.ts).
const EXAMPLES = ["kamino", "pyth-network", "raydium", "dogwifcoin", "binance-staked-sol"];
const CP = `${(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}%`;
const DEX = `${DEX_DEPTH_SHARE_OF_RESERVE * 100}%`;

export function MethodPage({ search }: { search: URLSearchParams }) {
  const asked = search.get("token") ?? "";
  const id = COIN_ID.test(asked) ? asked : EXAMPLES[0];
  return (
    <div className="sheet solo">
      <h1 className="cartouche">Method</h1>
      <div className="method-grid">
        <div className="method-text">
          <p>
            Last Venue Standing shows how much of a Solana token&apos;s ±2% sell depth survives if its biggest venue, an
            exchange or a Solana pool, goes away. Every figure comes from CoinGecko&apos;s API, except the pool cross-check,
            which uses Jupiter quotes.
          </p>

          <h2>1. Sell depth per venue</h2>
          <p>
            CoinGecko&apos;s coin tickers endpoint gives, for each market where the token trades, the US dollars it takes to
            push the price down 2% (<code>cost_to_move_down_usd</code>, or <code>cost_to_move_up_usd</code> when the token is
            the quote asset of the pair). Every page of tickers is read. Tickers marked stale or anomalous, tickers on other
            chains&apos; DEXs and tickers with no depth figure are left out of every total and listed under &quot;Excluded
            tickers&quot; on the token page.
          </p>
          <p>
            An exchange&apos;s depth is the sum over its tickers for the token. Each Solana DEX ticker is a pool and is listed
            on its own. Tickers carry no pool address, so each is matched to an onchain pool by its two tokens and by reserve;
            a pool that cannot be matched is marked &quot;pool not identified&quot;.
          </p>

          <h2>2. Reported and trusted depth</h2>
          <p>Every total is shown twice. Reported depth counts every venue at CoinGecko&apos;s figures. Trusted depth, the default:</p>
          <ul>
            <li>
              leaves out a venue whose reported depth is more than {MAX_DEPTH_TO_VOLUME}× its 24-hour volume, or which has no
              volume: an order book bigger than a whole day of trading is not likely to be filled. CoinGecko returns no trust
              score for these tickers, so volume is the only test.
            </li>
            <li>counts Solana pools at a depth that can actually be sold into (next section).</li>
          </ul>

          <h2>3. Solana pool depth</h2>
          <p>
            CoinGecko reports every Solana pool&apos;s ±2% depth as {DEX} of the pool&apos;s reserve, whatever the pool type.
            In a constant-product pool, selling <var>d</var> into a token reserve <var>x</var> moves the price by (
            <var>x</var> ÷ (<var>x</var> + <var>d</var>))². A 2% fall takes <var>d</var> = <var>x</var> × (1 ÷ √0.98 − 1),
            about 1.02% of <var>x</var>, and <var>x</var> is half the reserve: so the depth is {CP} of reserve, about a
            quarter of CoinGecko&apos;s figure.
          </p>
          <p>
            Each hour the three largest pools of four seed tokens are quoted on Jupiter, routed through that one pool only, so
            each of the 20 seed tokens is checked every five hours. A $20 sale gives the reference rate. A search then finds
            the sale whose average rate is {(TARGET_SHORTFALL * 100).toFixed(2)}% below it, which is the sale that moves a
            constant-product pool 2%. The search stops within 5% of that target or gives up after seven quotes.
          </p>
          <p>
            In the trusted view, a pool checked in the last 48 hours counts CoinGecko&apos;s current figure times the
            Jupiter ÷ CoinGecko ratio at the check (&quot;measured&quot;). Any other pool counts {CP} of its reserve
            (&quot;estimated&quot;). The estimate understates concentrated-liquidity pools (Orca Whirlpool, Raydium CLMM,
            Meteora DLMM), which can hold several times that near the price. The token page lists CoinGecko&apos;s figure,
            Jupiter&apos;s and the estimate for every checked pool, and marks pools where CoinGecko and Jupiter are more than
            25% apart.
          </p>

          <h2>4. Knock-out and dependence score</h2>
          <p>
            Total depth <var>T</var> is the sum over venues; a venue&apos;s share is its depth ÷ <var>T</var>. Knocking out
            venues leaves surviving depth <var>S</var> = <var>T</var> − their depth, and loses 1 − <var>S</var> ÷{" "}
            <var>T</var> of it.
          </p>
          <p>
            The dependence score is 100 × the largest venue&apos;s share: under 35 is spread, 35 to 65 concentrated, over 65
            single-venue. The sum of squared shares is shown beside it as a concentration index: 1 for a single venue, 1 ÷{" "}
            <var>n</var> for <var>n</var> equal venues.
          </p>

          <h2>5. Cost to sell</h2>
          <p>
            <var>S</var> is what it takes to push the price down 2%. A sale <var>X</var> no larger than <var>S</var> is shown
            as an approximate impact of 2% × <var>X</var> ÷ <var>S</var>. A larger sale is shown only as &quot;exceeds the 2%
            depth by <var>X</var> ÷ <var>S</var> times&quot;, with no price: beyond 2% the order books are not known.
          </p>

          <h2>6. Wallet ranking</h2>
          <p>
            Each holding&apos;s value is divided by the depth left after losing its top venue. Above 1, the position is bigger
            than what could be sold within 2% of the price if that venue went away, and the row is flagged.
          </p>

          <h2>What the numbers do not capture</h2>
          <ul>
            <li>±2% depth is the depth displayed at the time, not guaranteed execution: orders can be pulled.</li>
            <li>
              The knock-out is a static what-if. If a venue went away, some liquidity would move to the others and some
              arbitrage links would break.
            </li>
            <li>Exchange depth is self-reported through each exchange&apos;s API, and checked only against its own volume.</li>
            <li>
              Pool estimates understate concentrated-liquidity pools, and Jupiter checks cover only the three largest pools of
              the 20 seed tokens.
            </li>
            <li>CoinGecko refreshes tickers about every 60 seconds, and this site keeps an answer for 60 seconds.</li>
          </ul>

          <h2>Data</h2>
          <ul>
            <li>
              CoinGecko: <code>/coins/{"{id}"}/tickers?depth=true</code> for venue depth,{" "}
              <code>/onchain/networks/solana/tokens/{"{mint}"}/pools</code> for pools and reserves,{" "}
              <code>/onchain/wallets/{"{address}"}/balances</code> for holdings, and <code>/search</code>,{" "}
              <code>/coins/list</code> and <code>/onchain/networks/solana/tokens/{"{mint}"}/info</code> to find a token.
            </li>
            <li>
              Jupiter: <code>/swap/v1/quote</code>, direct routes on the pool&apos;s DEX only, for the pool cross-check.
            </li>
          </ul>
        </div>
        <aside className="method-example" aria-label="Worked example">
          <h2>Worked example on live data</h2>
          <div className="toggle picker-toggle" role="group" aria-label="Worked example token">
            {EXAMPLES.map((t) => (
              <Link key={t} to={`/method?token=${t}`} aria-current={t === id ? "true" : undefined}>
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
  const h = headline(map, "trusted");
  const reported = headline(map, "reported");
  const venues = venuesInView(map, "trusted");
  if (!h.top || !h.dependence) return <p>{map.name} has no trusted ±2% depth to work through.</p>;
  const top = h.top;
  const pool = venues.find((v) => v.type === "solana_pool");
  return (
    <div className="worked">
      <p>
        {map.name}, trusted view, from CoinGecko data read {map.dataAsOf ? utc(map.dataAsOf) : "at an unknown time"}{" "}
        (fetched {utc(fetchedAt)}).
      </p>
      <ol>
        <li>
          {venues.length} of {map.venues.length} venues pass the trust test. Their depth adds up to <var>T</var> ={" "}
          {usd(h.totalUsd)}.
        </li>
        <li>
          The largest is {top.name} with {usd(top.sellDepthUsd)}. Score = 100 × {usd(top.sellDepthUsd)} ÷ {usd(h.totalUsd)}{" "}
          = <strong>{h.dependence.score.toFixed(1)}</strong>, {h.dependence.label}. Sum of squared shares{" "}
          {h.dependence.hhi.toFixed(3)}.
        </li>
        <li>
          Knock out {top.name}: <var>S</var> = {usd(h.totalUsd)} − {usd(top.sellDepthUsd)} = {usd(h.survivingUsd)}, so{" "}
          {pct(h.dependence.topShare)} is lost.
        </li>
        {[10_000, 100_000].map((x) => (
          <li key={x}>{saleStep(x, h.survivingUsd)}</li>
        ))}
        {pool && <li>{poolStep(pool)}</li>}
      </ol>
      <p>
        The reported view repeats these steps on all {reported.venueCount} venues at CoinGecko&apos;s figures: score{" "}
        {reported.dependence ? reported.dependence.score.toFixed(1) : "none"}.{" "}
        <Link to={`/token/${map.coinId}?ko=${encodeURIComponent(top.id)}`}>Same figures on the token page</Link>.
      </p>
      <Attribution />
    </div>
  );
}

function saleStep(x: number, s: number) {
  const c = costToSell(x, s);
  if (c.kind === "estimate") return `Selling ${usd(x)}: 2% × ${usd(x)} ÷ ${usd(s)} = about ${c.impactPct.toFixed(2)}% price impact.`;
  if (c.kind === "exceeds") return `Selling ${usd(x)}: ${usd(x)} ÷ ${usd(s)} = ${c.multiple.toFixed(1)}, so the sale exceeds the 2% depth ${c.multiple.toFixed(1)} times; no price estimate.`;
  return `Selling ${usd(x)}: no depth left.`;
}

function poolStep(v: Venue) {
  const reported = usd(v.reportedDepthUsd ?? v.sellDepthUsd);
  if (v.depthSource === "measured" && v.check) {
    const ratio = v.check.jupiterUsd / v.check.reportedUsd;
    return `Largest trusted pool, ${v.name}: CoinGecko ${reported}. Jupiter measured ${usd(v.check.jupiterUsd)} against CoinGecko's ${usd(v.check.reportedUsd)} at ${utc(v.check.checkedAt)}, a ratio of ${ratio.toFixed(3)}, so it counts ${reported} × ${ratio.toFixed(3)} = ${usd(v.sellDepthUsd)}.`;
  }
  const reserve = v.pool?.reserveUsd;
  return reserve != null
    ? `Largest trusted pool, ${v.name}: CoinGecko ${reported}, ${DEX} of its ${usd(reserve)} reserve. Not checked on Jupiter, so it counts ${CP} × ${usd(reserve)} = ${usd(v.sellDepthUsd)}.`
    : `Largest trusted pool, ${v.name}: CoinGecko ${reported}; no pool matched, so it counts ${reported} × ${CP} ÷ ${DEX} = ${usd(v.sellDepthUsd)}.`;
}
