import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import type { WalletReport } from "../lib/api.ts";
import { days, pct, usd, usdShort, utc } from "../lib/format.ts";
import { PARTICIPATION } from "../lib/method/exit.ts";
import type { DepthView } from "../lib/method/venues.ts";
import { QUOTE_FITS_WITHIN, quoteFits, rankHoldings, type HoldingRow, type WalletSort } from "../lib/method/wallet.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { Attribution } from "./Attribution.tsx";
import { Hazard } from "./Hazard.tsx";
import { Link, navigate } from "./router.tsx";
import { useSellNow, type SellNow } from "./sellNow.ts";
import { connectAddress, useSolanaWallets } from "./wallets.ts";

/** A sell-now quote this far under the holding's value is marked, as a cross-check that far apart is (R7). */
const SELL_NOW_GAP = 0.25;
/** A holding is a write-off when Jupiter returns under this share of its value, or has no route for any part of it. */
const WRITE_OFF_BELOW = 0.1;
const isWriteOff = (valueUsd: number, q: SellNow) => q.state === "none" || (q.state === "ok" && q.usd < WRITE_OFF_BELOW * valueUsd);
/** The holding's quote shows it sells whole within 2% of its value, whatever its pool-depth ratios say. */
const sellsNow = (r: HoldingRow, q: SellNow | undefined) => q?.state === "ok" && quoteFits(r.holding.valueUsd, q.usd);

type Load = { state: "loading" } | { state: "done"; report: WalletReport } | { state: "failed" };

/** R5: holdings against the depth of their Solana pools and a day's trading there, ranked by position ÷ the depth left without each token's largest pool. */
export function WalletPage({ address, search }: { address: string; search: URLSearchParams }) {
  return (
    <div className="sheet solo">
      <h1 className="cartouche">Wallet</h1>
      <WalletInput initial={address} />
      {address &&
        (SOLANA_ADDRESS.test(address) ? (
          <Holdings key={address} address={address} search={search} />
        ) : (
          <p className="state whatif">Not a Solana address: {address}</p>
        ))}
    </div>
  );
}

export function WalletInput({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const wallets = useSolanaWallets();
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const a = value.trim();
    if (a) navigate(`/wallet/${encodeURIComponent(a)}`);
  };
  const connect = async (i: number) => {
    setError(null);
    try {
      const a = await connectAddress(wallets[i]);
      if (a) navigate(`/wallet/${encodeURIComponent(a)}`);
      else setError("The wallet returned no Solana account.");
    } catch {
      setError("The wallet did not connect.");
    }
  };
  return (
    <form className="wallet-input" onSubmit={submit}>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Paste a Solana wallet address"
        aria-label="Solana wallet address"
        spellCheck={false}
      />
      <button type="submit" className="btn primary">
        Show holdings
      </button>
      {wallets.map((w, i) => (
        <button type="button" className="btn" key={w.name} onClick={() => connect(i)}>
          <img src={w.icon} alt="" width={16} height={16} /> Connect {w.name}
        </button>
      ))}
      {wallets.length === 0 && <p className="note">No Solana wallet extension found; paste an address instead.</p>}
      {error && <p className="note">{error}</p>}
    </form>
  );
}

function Holdings({ address, search }: { address: string; search: URLSearchParams }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/wallet/${encodeURIComponent(address)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<WalletReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [address, attempt]);

  const retry = (
    <button
      type="button"
      onClick={() => {
        setLoad({ state: "loading" });
        setAttempt((n) => n + 1);
      }}
    >
      Try again
    </button>
  );
  const state = (children: ReactNode) => <p className="state whatif">{children}</p>;
  // Largest first, coins before unlisted tokens; holdings with no value have nothing to compare a quote with.
  const quotes = useSellNow(load.state === "done" && load.report.ok ? load.report.holdings.filter((h) => h.valueUsd !== null) : []);
  if (load.state === "loading") return state("Reading holdings and venue depth…");
  if (load.state === "failed") return state(<>Could not reach the server. {retry}</>);
  const res = load.report;
  if (!res.ok) {
    if (res.status === 400 || res.status === 404) return state(<>CoinGecko has no Solana holdings for {address}.</>);
    return state(
      <>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </>,
    );
  }

  const view: DepthView = search.get("view") === "quoted" ? "quoted" : "counted";
  const sort: WalletSort = search.get("sort") === "dependence" ? "dependence" : "exit";
  const href = (next: { view?: DepthView; sort?: WalletSort }) => {
    const q = new URLSearchParams();
    if ((next.view ?? view) !== "counted") q.set("view", next.view ?? view);
    if ((next.sort ?? sort) !== "exit") q.set("sort", next.sort ?? sort);
    const s = q.toString();
    return `/wallet/${address}${s ? `?${s}` : ""}`;
  };
  const all = rankHoldings(res.holdings, view, sort);
  const rows = all.filter((r) => !r.holding.unlisted);
  const unlisted = all.filter((r) => r.holding.unlisted);
  const fits = (r: HoldingRow) => sellsNow(r, quotes.get(r.holding.mint));
  const flagged = rows.filter((r) => r.flagged && !fits(r)).length;
  const larger = rows.filter((r) => r.nowRatio !== null && r.nowRatio > 1);
  const over = larger.filter((r) => !fits(r)).length;
  const assessed = rows.filter((r) => r.exitRatio !== null).length;

  return (
    <>
      <section className="headline">
        <p className="lead">{summary(rows.length, assessed, over, flagged, larger.length - over, view)}</p>
        {assessed > 0 && assessed < rows.length && (
          <p className="sub">{rows.length - assessed} more could not be assessed: no venue depth for them in this view.</p>
        )}
        <SellNowLine rows={rows} quotes={quotes} />
        <p className="note">
          Sell now is a live Jupiter quote for the whole holding, in USDC, beside its value at CoinGecko&apos;s price. A
          write-off returns under {WRITE_OFF_BELOW * 100}% of its value, or has no route even for 1% of it.
          Pool depth is what the token&apos;s Solana pools take within 2% of the price: a wallet sells there, and so does
          the quote. Depth on exchanges needs an account on each and is shown under it, not counted. Position ÷ depth
          above 1× means the whole position does not fit. Days are at {PARTICIPATION * 100}% of the pools&apos; last 24
          hours of trading. Position ÷ left repeats the ratio without the largest pool. Most pool depths are estimates,
          so a quote that returns within {QUOTE_FITS_WITHIN * 100}% of the value overrides them: that row is not marked.
          Fetched {utc(res.fetchedAt)}.
        </p>
      </section>

      <div className="controls">
        <span className="toggle" role="group" aria-label="Depth shown">
          <Link to={href({ view: "counted" })} aria-current={view === "counted" ? "true" : undefined}>
            Counted
          </Link>
          <Link to={href({ view: "quoted" })} aria-current={view === "quoted" ? "true" : undefined}>
            Quoted
          </Link>
        </span>
        <span className="sep" aria-hidden="true" />
        <span className="k">Rank by:</span>
        <span className="toggle" role="group" aria-label="Rank holdings by">
          <Link to={href({ sort: "exit" })} aria-current={sort === "exit" ? "true" : undefined}>
            Position ÷ depth left
          </Link>
          <Link to={href({ sort: "dependence" })} aria-current={sort === "dependence" ? "true" : undefined}>
            Dependence on one pool
          </Link>
        </span>
      </div>

      {rows.length > 0 && <HoldingsTable rows={rows} view={view} quotes={quotes} />}
      <Attribution />

      {unlisted.length > 0 && (
        <section aria-labelledby="unlisted-h">
          <h2 id="unlisted-h">Tokens with no CoinGecko coin page: {unlisted.length}</h2>
          <SellNowLine rows={unlisted} quotes={quotes} />
          <p className="note">
            Assessed from their Solana pools against SOL, USDC or USDT alone; depth is estimated from pool reserves, and
            Quoted is 2% of each reserve. Tokens sent to a wallet unasked often show a value they cannot be sold for: the
            Jupiter quote is the check.
          </p>
          <HoldingsTable rows={unlisted} view={view} quotes={quotes} />
          <Attribution />
        </section>
      )}

      {(res.unranked.length > 0 || res.unread > 0) && (
        <details>
          <summary>
            Not assessed: {res.unranked.length} holding(s)
            {res.unread > 0 && `; ${res.unread} smaller holding(s) not read`}
          </summary>
          <div className="table-wrap">
            <table className="venues">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Mint</th>
                  <th className="num">Value</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {res.unranked.map((u) => (
                  <tr key={u.mint}>
                    <td>{u.symbol}</td>
                    <td>
                      <code title={u.mint}>
                        {u.mint.slice(0, 4)}…{u.mint.slice(-4)}
                      </code>
                    </td>
                    <td className="num">{u.valueUsd !== null ? usd(u.valueUsd) : "–"}</td>
                    <td>{u.reason === "no_coin" ? "no CoinGecko coin, and no pool against SOL, USDC or USDT read" : "past the ranking limit"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <p className="note">Holdings under $1 and SOL itself are not read. Static what-if: in practice some liquidity would move to the venues left.</p>
    </>
  );
}

function HoldingsTable({ rows, view, quotes }: { rows: HoldingRow[]; view: DepthView; quotes: Map<string, SellNow> }) {
  return (
    <div className="table-wrap">
      <table className="venues holdings stack">
        <thead>
          <tr>
            <th>Token</th>
            <th className="num">Value</th>
            <th className="num">Sell now</th>
            <th className="num">Against value</th>
            <th className="num">Pool depth</th>
            <th className="num">Position ÷ depth</th>
            <th className="num">Days at {PARTICIPATION * 100}%</th>
            <th>Largest pool</th>
            <th className="num">Position ÷ left</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <HoldingLine key={r.holding.mint} r={r} view={view} quote={quotes.get(r.holding.mint)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The holdings' value at CoinGecko's prices beside what Jupiter quotes for selling each one whole, once every quote is in. */
function SellNowLine({ rows, quotes }: { rows: HoldingRow[]; quotes: Map<string, SellNow> }) {
  const valued = rows.filter((r) => r.holding.valueUsd !== null);
  if (valued.length === 0) return null;
  const settled = valued.filter((r) => quotes.has(r.holding.mint));
  if (settled.length < valued.length) {
    return (
      <p className="sub sell-now" aria-live="polite">
        Quoting each holding on Jupiter: {settled.length} of {valued.length}…
      </p>
    );
  }
  let paper = 0;
  let now = 0;
  let n = 0;
  for (const r of valued) {
    const q = quotes.get(r.holding.mint)!;
    if (q.state !== "ok") continue;
    paper += r.holding.valueUsd!;
    now += q.usd;
    n++;
  }
  const state = (s: SellNow["state"]) => valued.filter((r) => quotes.get(r.holding.mint)!.state === s).length;
  const whole = state("part") + state("none");
  const noRoute = whole > 0 ? ` Jupiter has no route for ${whole === valued.length ? "any of them" : `${whole} more`} sold whole.` : "";
  const dead = valued.filter((r) => isWriteOff(r.holding.valueUsd!, quotes.get(r.holding.mint)!));
  const deadPaper = dead.reduce((a, r) => a + r.holding.valueUsd!, 0);
  const deadNow = dead.reduce((a, r) => {
    const q = quotes.get(r.holding.mint)!;
    return a + (q.state === "ok" ? q.usd : 0);
  }, 0);
  const diff = now / paper - 1;
  return (
    <>
      <p className="sub sell-now">
        {n === 0 ? (
          noRoute.trim() || "The Jupiter quotes could not be read."
        ) : (
          <>
            At CoinGecko&apos;s prices {n === 1 ? "1 holding is" : `${n} holdings are`} worth <b>{usdShort(paper)}</b>. Sold now
            through Jupiter {n === 1 ? "it returns" : "they return"} about <b>{usdShort(now)}</b>,{" "}
            {pct(Math.abs(diff), diff > -0.1 && diff < 0.1 ? 1 : 0)} {diff < 0 ? "less" : "more"}.{noRoute}
          </>
        )}
      </p>
      {dead.length > 0 && (
        <p className="sub write-offs">
          <Hazard /> Write-offs: {dead.length === 1 ? "1 holding shows" : `${dead.length} holdings show`} <b>{usdShort(deadPaper)}</b>{" "}
          on paper and {dead.length === 1 ? "returns" : "return"} <b>{deadNow > 0 ? usdShort(deadNow) : "nothing"}</b> on Jupiter (
          {dead
            .slice(0, 4)
            .map((r) => r.holding.symbol.toUpperCase())
            .join(", ")}
          {dead.length > 4 && ` and ${dead.length - 4} more`}).
        </p>
      )}
    </>
  );
}

function HoldingLine({ r, view, quote }: { r: HoldingRow; view: DepthView; quote: SellNow | undefined }) {
  const { holding: hd, top, dependence } = r;
  const q = new URLSearchParams();
  if (view === "quoted") q.set("view", "quoted");
  // The token page opens on the exit plan for this position.
  if (hd.valueUsd !== null && hd.valueUsd >= 1) {
    q.set("sell", String(Math.round(hd.valueUsd)));
    q.set("held", String(Math.round(hd.valueUsd)));
  }
  const qs = q.toString();
  const token = (
    <td className="lead-cell">
      <Link to={`/token/${encodeURIComponent(hd.coinId)}${qs ? `?${qs}` : ""}`}>
        <span className="sym">{hd.symbol.toUpperCase()}</span>
      </Link>{" "}
      <span className="note">
        {hd.name}
        {hd.partial && " (ticker limit reached, depth may be incomplete)"}
      </span>
    </td>
  );
  const diff = quote?.state === "ok" && hd.valueUsd ? quote.usd / hd.valueUsd - 1 : null;
  const fits = sellsNow(r, quote);
  const marked = r.flagged && !fits;
  const over = r.nowRatio !== null && r.nowRatio > 1;
  const value = (
    <>
      <td className="num" data-label="Value">
        {hd.valueUsd !== null ? usdShort(hd.valueUsd) : "–"}
      </td>
      <td className="num" data-label="Sell now">
        {hd.valueUsd === null ? (
          "–"
        ) : !quote ? (
          <span className="note">quoting…</span>
        ) : quote.state === "ok" ? (
          usdShort(quote.usd)
        ) : quote.state === "part" ? (
          <span className="over" title="Jupiter has no route for the whole holding">
            <Hazard /> {pct(quote.fraction, 0)} of it returns {usdShort(quote.usd)}
          </span>
        ) : quote.state === "none" ? (
          <span className="over">
            <Hazard /> no route
          </span>
        ) : (
          <span className="note">no quote</span>
        )}
      </td>
      <td className="num" data-label="Against value">
        {diff === null ? (
          "–"
        ) : (
          <span className={diff < -SELL_NOW_GAP ? "over" : undefined}>
            {diff < -SELL_NOW_GAP && <Hazard label={`More than ${SELL_NOW_GAP * 100}% under its value`} />} {diff < 0 ? "−" : "+"}
            {pct(Math.abs(diff), Math.abs(diff) < 0.1 ? 1 : 0)}
          </span>
        )}
      </td>
    </>
  );
  if (!top || !dependence) {
    return (
      <tr className={marked ? "flagged" : undefined}>
        {token}
        {value}
        <td colSpan={5} className="note wide-cell">
          {!r.read
            ? "venue data unavailable"
            : r.exchangesUsd > 0
              ? `no ${view} depth in Solana pools; ${usdShort(r.exchangesUsd)} on exchanges, which need an account`
              : `no ${view} sell depth within 2%`}
        </td>
      </tr>
    );
  }
  return (
    <tr className={marked ? "flagged" : undefined}>
      {token}
      {value}
      <td className="num dep" data-label="Pool depth">
        {usdShort(r.poolsUsd)}
        {r.exchangesUsd > 0 && (
          <span className="more" title="Needs an account on each exchange; not counted in the ratios">
            +{usdShort(r.exchangesUsd)} on exchanges
          </span>
        )}
      </td>
      <td className="num" data-label="Position ÷ depth">
        <span className={over && !fits ? "over" : undefined}>
          {over && !fits && <Hazard label="Larger than the pool depth" />} {r.nowRatio !== null ? `${ratio(r.nowRatio)}×` : "–"}
        </span>
        {over && fits && (
          <span className="more" title="The Jupiter quote returns within 2% of the value, so the pool depth figure is low for this token">
            the quote fits
          </span>
        )}
      </td>
      <td className="num" data-label={`Days at ${PARTICIPATION * 100}%`}>
        {r.exitDays !== null ? days(r.exitDays) : hd.valueUsd === null ? "–" : "no trading"}
      </td>
      <td data-label="Largest pool">
        {top.name}, {pct(dependence.topShare, 0)}
      </td>
      <td className="num ratio end" data-label="Position ÷ left">
        {marked && <Hazard label="Larger than the pool depth left" />}{" "}
        {r.exitRatio === Infinity ? "nothing left" : r.exitRatio !== null ? `${ratio(r.exitRatio)}×` : "–"}
      </td>
    </tr>
  );
}

function summary(ranked: number, assessed: number, over: number, flagged: number, quoted: number, view: DepthView) {
  if (ranked === 0) return "No holding worth $1 or more in this wallet has a CoinGecko coin page.";
  if (assessed === 0) return `None of the ${ranked} ranked holdings has ${view} sell depth to assess.`;
  const more = flagged - over;
  const sold =
    quoted > 0 ? ` ${quoted} more ${quoted === 1 ? "is" : "are"} by that figure, but Jupiter quotes ${quoted === 1 ? "it" : "them"} within ${QUOTE_FITS_WITHIN * 100}% of ${quoted === 1 ? "its" : "their"} value.` : "";
  const stress = (more > 0 ? ` ${more} more would be if ${more === 1 ? "its" : "their"} largest pool lost its liquidity.` : "") + sold;
  if (over === 0) return `All ${assessed} assessed holdings fit within the ${view} depth of their Solana pools, 2% from the price.${stress}`;
  return `${over} of ${assessed} assessed holdings are larger than the ${view} depth of their Solana pools within 2% of the price.${stress}`;
}

const ratio = (x: number) => (x >= 10 ? Math.round(x).toLocaleString("en-US") : x >= 0.01 ? x.toFixed(2) : "<0.01");
