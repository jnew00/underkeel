import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode, type SubmitEvent } from "react";
import type { WalletReport } from "../lib/api.ts";
import { pct, times, timeToSell, usd, usdShort, utc } from "../lib/format.ts";
import { USDC_MINT } from "../lib/jupiter.ts";
import { PARTICIPATION } from "../lib/method/exit.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { QUOTE_FITS_WITHIN, quoteFits, rankHoldings, type HoldingRow, type WalletSort } from "../lib/method/wallet.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { Attribution } from "./Attribution.tsx";
import { Hazard } from "./Hazard.tsx";
import { Link, navigate } from "./router.tsx";
import { restoreSales, SALE_HOST, SalePanel, saleKey, SaleScope, saleSize, SellButton, SELLS_HERE, UnlistedSales, useAnySale, useFinals, useSale } from "./Sale.tsx";
import { useSellNow, type SellNow } from "./sellNow.ts";
import { canSign, connectAddress, useConnected, useSolanaWallets } from "./wallets.ts";

/** A sell-now quote this far under the holding's value is marked, as a cross-check that far apart is (R7). */
const SELL_NOW_GAP = 0.25;
/** A holding is a write-off when Jupiter returns under this share of its value, or has no route for any part of it. */
const WRITE_OFF_BELOW = 0.1;
const soldLabel = (label: string) => (label === "the whole holding" ? "sold" : `${label} sold`);
const isWriteOff = (valueUsd: number, q: SellNow) => q.state === "none" || (q.state === "ok" && q.usd < WRITE_OFF_BELOW * valueUsd);
/**
 * The quote shows a holding larger than its pool depth sells whole within 2% of the price anyway, so
 * the pool figure is low. For a holding that fits, it says nothing about losing the largest pool.
 */
const sellsNow = (r: HoldingRow, q: SellNow | undefined) =>
  r.nowRatio !== null && r.nowRatio > 1 && q?.state === "ok" && quoteFits(r.holding.valueUsd, q.usd);
/** "1%": the shortfall a sale that moves the price 2% gets. */
const FITS_PCT = `${Math.round(QUOTE_FITS_WITHIN * 100)}%`;

type Load = { state: "loading" } | { state: "done"; report: WalletReport } | { state: "failed" };

/** R5: holdings against the depth of their Solana pools and a day's trading there, ranked by position ÷ the depth left without each token's largest pool. */
export function WalletPage({ address, search }: { address: string; search: URLSearchParams }) {
  return (
    <div className="sheet solo">
      {address && SOLANA_ADDRESS.test(address) ? (
        <>
          <WalletBar key={address} address={address} />
          <Holdings key={`h:${address}`} address={address} search={search} />
        </>
      ) : (
        <>
          <h1 className="cartouche">Wallet</h1>
          <WalletInput initial={address} />
          {address && <p className="state whatif">Not a Solana address: {address}</p>}
        </>
      )}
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

/** The wallet shown, shortened, with its connection state; the address field opens on Change. */
function WalletBar({ address }: { address: string }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wallets = useSolanaWallets();
  const connected = useConnected();
  const seller = canSign(connected, address);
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
    <>
      <div className="wallet-bar">
        <h1 className="cartouche">Wallet</h1>
        <code className="addr" title={address}>
          {address.slice(0, 4)}…{address.slice(-4)}
        </code>
        {seller ? (
          <span className="linked">
            <img src={connected!.wallet.icon} alt="" width={16} height={16} /> {connected!.wallet.name} connected
          </span>
        ) : (
          SELLS_HERE &&
          wallets.map((w, i) => (
            <button type="button" className="btn" key={w.name} onClick={() => connect(i)}>
              <img src={w.icon} alt="" width={16} height={16} /> Connect {w.name} to sell
            </button>
          ))
        )}
        <button type="button" className="linkish" aria-expanded={editing} onClick={() => setEditing((e) => !e)}>
          {editing ? "Cancel" : "Change wallet"}
        </button>
      </div>
      {error && <p className="note">{error}</p>}
      {editing && <WalletInput initial="" />}
    </>
  );
}

function Holdings({ address, search }: { address: string; search: URLSearchParams }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  // After a sale finalizes, the balances are read again, twice: CoinGecko's lag behind the chain.
  const [fresh, setFresh] = useState(0);
  const finals = useFinals();
  const seenFinals = useRef(finals);
  useEffect(() => {
    if (finals === seenFinals.current) return;
    seenFinals.current = finals;
    const timers = [15_000, 60_000].map((ms) => setTimeout(() => setFresh((n) => n + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [finals]);

  useEffect(() => {
    // Sales signed in another tab show here too.
    restoreSales(address);
    const onStorage = (e: StorageEvent) => e.key?.startsWith("underkeel:sale:") && restoreSales(address);
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, [address]);
  const wallets = useSolanaWallets();
  const seller = SELLS_HERE && canSign(useConnected(), address);
  useEffect(() => {
    const ctrl = new AbortController();
    // The reads after a sale skip the browser's cache: the route's answers are cached 60 s.
    fetch(`/api/wallet/${encodeURIComponent(address)}`, { signal: ctrl.signal, cache: fresh > 0 ? "no-store" : "default" })
      .then((r) => r.json() as Promise<WalletReport>)
      // A refresh that fails or errors keeps the holdings shown.
      .then((report) => setLoad((l) => (fresh > 0 && l.state === "done" && !report.ok ? l : { state: "done", report })))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad((l) => (fresh > 0 && l.state === "done" ? l : { state: "failed" }));
      });
    return () => ctrl.abort();
  }, [address, attempt, fresh]);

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
  // A pending sale shows whether or not the holdings load.
  const withPending = (children: ReactNode) => (
    <SaleScope value={{ address }}>
      <UnlistedSales address={address} listed={new Set()} />
      {children}
    </SaleScope>
  );
  const state = (children: ReactNode) => withPending(<p className="state whatif">{children}</p>);
  // Largest first, coins before unlisted tokens; holdings with no value have nothing to compare a quote with.
  const quotes = useSellNow(load.state === "done" && load.report.ok ? load.report.holdings.filter((h) => h.valueUsd !== null) : []);
  if (load.state === "loading") return withPending(<Skeleton />);
  if (load.state === "failed") return state(<>Could not reach the server. {retry}</>);
  const res = load.report;
  if (!res.ok) {
    if (res.status === 400 || res.status === 404) return state(<>CoinGecko has no Solana holdings for {address}.</>);
    if (res.status === 429) return state(<>Too many lookups in the last minute. Wait a minute, then {retry}</>);
    if (res.budget) return state(<>Underkeel has used its CoinGecko call allowance for now. Try again within the hour.</>);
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
    <SaleScope value={{ address }}>
      <section className="headline wallet-head">
        <SellNowLine rows={rows} quotes={quotes} />
        <p className="verdict">{summary(rows.length, assessed, over, flagged, larger.length - over, view)}</p>
        {assessed > 0 && assessed < rows.length && (
          <p className="note">{rows.length - assessed} more could not be assessed: no venue depth for them in this view.</p>
        )}
        {seller ? (
          <p className="note sell-hint">Sell opens a Jupiter order to review; nothing is sent until you sign it.</p>
        ) : (
          wallets.length > 0 &&
          !SELLS_HERE && (
            <p className="note sell-hint">
              Selling from a row runs on <a href={`https://${SALE_HOST}/wallet/${address}`}>{SALE_HOST}</a>.
            </p>
          )
        )}
        <UnlistedSales address={address} listed={new Set(all.map((r) => r.holding.mint))} />
      </section>

      <details className="view-opts" open={view !== "counted" || sort !== "exit" || undefined}>
        <summary>View options</summary>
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
              Size without the largest pool
            </Link>
            <Link to={href({ sort: "dependence" })} aria-current={sort === "dependence" ? "true" : undefined}>
              Dependence on one pool
            </Link>
          </span>
        </div>
      </details>

      {rows.length > 0 && <HoldingsTables rows={rows} view={view} quotes={quotes} />}
      <Attribution />
      <details className="explainer">
        <summary>How to read this</summary>
        <p className="note">
          Sells for is a live Jupiter quote for the whole holding, in USDC, set against its value at CoinGecko&apos;s
          price. A write-off returns under {WRITE_OFF_BELOW * 100}% of its value, or has no route even for 1% of it. The
          bar is the depth of the token&apos;s Solana pools within 2% of the price, where a wallet sells and the quote is
          routed: the dark part is the holding, the dashed line what is left without the largest pool. Depth on exchanges
          needs an account on each and is not counted. Time to sell is how long the holding takes to sell if each day it is no more than {PARTICIPATION * 100}% of the
          pools&apos; trading, so the sale itself barely moves the price. Most pool depths are estimates, so for a holding larger than its pool depth, a quote within {FITS_PCT} of
          the value (what a sale that moves the price 2% returns) overrides them: that row is not marked. Holdings under $1 and SOL
          itself are not read. Static what-if: in practice some liquidity would move to the venues left. Fetched {utc(res.fetchedAt)}.
        </p>
      </details>

      {unlisted.length > 0 && (
        <section aria-labelledby="unlisted-h">
          <h2 id="unlisted-h">Tokens with no CoinGecko coin page: {unlisted.length}</h2>
          <SellNowLine rows={unlisted} quotes={quotes} />
          <p className="note">
            Assessed from their Solana pools against SOL, USDC or USDT alone; depth is estimated from pool reserves, and
            Quoted is 2% of each reserve. Tokens sent to a wallet unasked often show a value they cannot be sold for: the
            Jupiter quote is the check.
          </p>
          <HoldingsTables rows={unlisted} view={view} quotes={quotes} />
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
            <table className="venues stack" aria-label="Holdings not assessed">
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
                    <td className="lead-cell">{u.symbol}</td>
                    <td data-label="Mint">
                      <code title={u.mint}>
                        {u.mint.slice(0, 4)}…{u.mint.slice(-4)}
                      </code>
                    </td>
                    <td className="num" data-label="Value">
                      {u.valueUsd !== null ? usd(u.valueUsd) : "–"}
                    </td>
                    <td className="wide-cell" data-label="Reason">{u.reason === "no_coin" ? "no CoinGecko coin, and no pool against SOL, USDC or USDT read" : "past the ranking limit"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </SaleScope>
  );
}

/** Holdings worth less than this fold into a closed list under the table: rows of $2 tokens crowd out the positions. */
const DUST_BELOW = 10;

function HoldingsTables({ rows, view, quotes }: { rows: HoldingRow[]; view: DepthView; quotes: Map<string, SellNow> }) {
  const dust = rows.filter((r) => r.holding.valueUsd !== null && r.holding.valueUsd < DUST_BELOW);
  // A sale under way or just made shows open, rather than hidden in the closed list.
  const { address } = useContext(SaleScope);
  const dustSale = useAnySale(dust.map((r) => saleKey(address, r.holding.mint)));
  const main = rows.filter((r) => !dust.includes(r));
  const dustUsd = dust.reduce((a, r) => a + r.holding.valueUsd!, 0);
  return (
    <>
      {main.length > 0 && <HoldingsTable rows={main} view={view} quotes={quotes} />}
      {dust.length > 0 && (
        <details className="dust" open={dustSale || undefined}>
          <summary>
            {dust.length === 1 ? "1 holding" : `${dust.length} holdings`} under ${DUST_BELOW}, {usd(dustUsd)} in all
          </summary>
          <HoldingsTable rows={dust} view={view} quotes={quotes} />
        </details>
      )}
    </>
  );
}

function HoldingsTable({ rows, view, quotes }: { rows: HoldingRow[]; view: DepthView; quotes: Map<string, SellNow> }) {
  return (
    <div className="table-wrap">
      <table className="venues holdings stack" aria-label="Holdings against pool depth">
        <thead>
          <tr>
            <th>Token</th>
            <th className="num">Value</th>
            <th className="num" title="A live Jupiter quote for the whole holding, in USDC">
              Sells for
            </th>
            <th title="The holding against the depth of the token's Solana pools within 2% of the price">Against pool depth</th>
            <th className="num" title={`Selling no more than ${PARTICIPATION * 100}% of each day's trading in the token's Solana pools`}>
              Time to sell
              <span className="th-sub">at {PARTICIPATION * 100}% of daily volume</span>
            </th>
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

/**
 * The holdings' value at CoinGecko's prices beside what Jupiter quotes for selling each one whole.
 * The totals run as the quotes come in, largest holding first, so the figure that matters is there early.
 */
function SellNowLine({ rows, quotes }: { rows: HoldingRow[]; quotes: Map<string, SellNow> }) {
  const valued = rows.filter((r) => r.holding.valueUsd !== null);
  if (valued.length === 0) return null;
  const settled = valued.filter((r) => quotes.has(r.holding.mint));
  const quoting = settled.length < valued.length;
  const progress = quoting && (
    <span className="src">
      {" "}
      Quoting on Jupiter: {settled.length} of {valued.length}…
    </span>
  );
  let paper = 0;
  let now = 0;
  let n = 0;
  for (const r of settled) {
    const q = quotes.get(r.holding.mint)!;
    if (q.state !== "ok") continue;
    paper += r.holding.valueUsd!;
    now += q.usd;
    n++;
  }
  const state = (s: SellNow["state"]) => settled.filter((r) => quotes.get(r.holding.mint)!.state === s).length;
  const whole = state("part") + state("none");
  const noRoute =
    whole > 0 ? ` Jupiter has no route for ${!quoting && whole === valued.length ? "any of them" : `${whole} more`} sold whole.` : "";
  const dead = settled.filter((r) => isWriteOff(r.holding.valueUsd!, quotes.get(r.holding.mint)!));
  const deadPaper = dead.reduce((a, r) => a + r.holding.valueUsd!, 0);
  const deadNow = dead.reduce((a, r) => {
    const q = quotes.get(r.holding.mint)!;
    return a + (q.state === "ok" ? q.usd : 0);
  }, 0);
  const diff = now / paper - 1;
  return (
    <>
      {/* The figures keep their place from the first render, so nothing moves as the quotes come in. */}
      <p className="sub sell-now figs" aria-live="polite">
        <span className="fig">
          <span className="k">{n === 1 ? "1 holding" : `${n || valued.length} holdings`} at CoinGecko prices</span>
          <b>{n > 0 ? usdShort(paper) : quoting ? "…" : "–"}</b>
        </span>
        <span className="fig now">
          <span className="k">sold now through Jupiter</span>
          <span className="row">
            <b>{n > 0 ? usdShort(now) : quoting ? "…" : "–"}</b>
            {n > 0 && (
              <span className={`diff${diff < -SELL_NOW_GAP ? " over" : ""}`}>
                {diff < 0 ? "−" : "+"}
                {pct(Math.abs(diff), diff > -0.1 && diff < 0.1 ? 1 : 0)}
              </span>
            )}
          </span>
        </span>
        <span className="src">
          {n === 0 && !quoting ? noRoute.trim() || "The Jupiter quotes could not be read." : noRoute.trim()}
          {progress}
        </span>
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
  const { address } = useContext(SaleScope);
  const seller = SELLS_HERE && canSign(useConnected(), address);
  const sale = useSale(saleKey(address, hd.mint));
  const size = saleSize(hd, quote);
  const panel = sale && (
    <tr className="sell-row">
      <td colSpan={5}>
        <SalePanel mint={hd.mint} />
      </td>
    </tr>
  );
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
      </span>{" "}
      {!(seller && size) && (
        <a className="jup" href={jupiterSell(hd.mint)} target="_blank" rel="noopener noreferrer">
          Sell on Jupiter
        </a>
      )}
    </td>
  );
  const diff = quote?.state === "ok" && hd.valueUsd ? quote.usd / hd.valueUsd - 1 : null;
  const fits = sellsNow(r, quote);
  const marked = r.flagged && !fits;
  const value = (
    <>
      <td className="num" data-label="Value">
        {hd.valueUsd !== null ? usdShort(hd.valueUsd) : "–"}
      </td>
      <td className="num" data-label="Sells for">
        <span key={quote?.state ?? "quoting"} className="arrive">
          {hd.valueUsd === null ? (
            "–"
          ) : sale?.step === "sold" || quote?.state === "sold" ? (
            <span className="note">{soldLabel(sale?.step === "sold" ? sale.label : (quote as { label: string }).label)}</span>
          ) : !quote ? (
            <>
              <span className="note">quoting…</span>
              <span className="more" aria-hidden="true">&nbsp;</span>
            </>
          ) : quote.state === "ok" ? (
            <>
              {usdShort(quote.usd)}
              {diff !== null && (
                <span className={`more${diff < -SELL_NOW_GAP ? " over" : ""}`}>
                  {diff < -SELL_NOW_GAP && <Hazard label={`More than ${SELL_NOW_GAP * 100}% under its value`} />} {diff < 0 ? "−" : "+"}
                  {pct(Math.abs(diff), Math.abs(diff) < 0.1 ? 1 : 0)} against value
                </span>
              )}
            </>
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
        </span>
        {size ? <SellButton h={hd} size={size} connected={seller} /> : seller && !quote && <span className="sell-slot" aria-hidden="true" />}
      </td>
    </>
  );
  if (!top || !dependence) {
    return (
      <>
      <tr className={marked ? "flagged" : undefined}>
        {token}
        {value}
        <td colSpan={2} className="note wide-cell">
          {!r.read
            ? "venue data unavailable"
            : r.exchangesUsd > 0
              ? `no ${view} depth in Solana pools; ${usdShort(r.exchangesUsd)} on exchanges, which need an account`
              : `no ${view} sell depth within 2%`}
        </td>
      </tr>
      {panel}
      </>
    );
  }
  return (
    <>
    <tr className={marked ? "flagged" : undefined}>
      {token}
      {value}
      <FitCell r={r} top={top} topShare={dependence.topShare} fits={fits} marked={marked} />
      <td className="num end" data-label={`Time to sell at ${PARTICIPATION * 100}% of volume`} title={`Selling no more than ${PARTICIPATION * 100}% of each day's trading in its Solana pools`}>
        {r.exitDays !== null ? timeToSell(r.exitDays) : hd.valueUsd === null ? "–" : "no trading"}
      </td>
    </tr>
    {panel}
    </>
  );
}

/**
 * The holding against its token's Solana pools: a bar of their depth within 2% (soundings), the
 * holding as the dark part, and a dashed line where the depth left without the largest pool ends.
 */
function FitCell({ r, top, topShare, fits, marked }: { r: HoldingRow; top: Venue; topShare: number; fits: boolean; marked: boolean }) {
  const now = r.nowRatio;
  const exchanges = r.exchangesUsd > 0 && (
    <span title="Needs an account on each exchange; not counted">, +{usdShort(r.exchangesUsd)} on exchanges</span>
  );
  if (now === null) {
    return (
      <td data-label="Against pool depth">
        <span className="d">{usdShort(r.poolsUsd)}</span> in Solana pools{exchanges}
      </td>
    );
  }
  const over = now > 1 && !fits;
  const leftWithout = `without the ${top.name} pool (${pct(topShare, 0)} of it)`;
  const leftLine =
    r.exitRatio === Infinity ? `nothing left ${leftWithout}` : r.exitRatio !== null ? `${multiple(r.exitRatio)} ${leftWithout}` : null;
  return (
    <td className="fit-cell" data-label="Against pool depth" title={leftLine ? `The holding is ${leftLine}` : undefined}>
      <span className="fit">
        <span
          className={`fit-bar${over ? " over" : ""}`}
          style={{ "--use": Math.min(now, 1), "--left": 1 - topShare } as CSSProperties}
          aria-hidden="true"
        />
        <span className={`d${over ? " over" : ""}`}>
          {over && <Hazard label="Larger than the pool depth" />} {now <= 1 ? pct(now, now < 0.1 ? 1 : 0) : multiple(now)}
        </span>
      </span>
      <span className="more">
        {now <= 1 ? "of" : "the"} <span className="d">{usdShort(r.poolsUsd)}</span> in Solana pools{exchanges}
      </span>
      {now > 1 && fits ? (
        <span className="more" title={`The Jupiter quote returns within ${FITS_PCT} of the value, what a sale that moves the price 2% returns, so the pool depth figure is low for this token`}>
          the quote fits
        </span>
      ) : (
        marked &&
        now <= 1 &&
        leftLine && (
          <span className="more over">
            <Hazard label="Larger than the pool depth left" /> {leftLine}
          </span>
        )
      )}
    </td>
  );
}

/** Jupiter's swap page, set to sell the token for USDC. */
const jupiterSell = (mint: string) => `https://jup.ag/swap?sell=${mint}&buy=${USDC_MINT}`;

/**
 * The headline. `over`: larger than their pool depth, with no quote to say otherwise. `quoted`:
 * larger by that figure, but quoted within FITS_PCT of their value. `flagged`: over, or larger
 * than the depth left without their largest pool.
 */
function summary(ranked: number, assessed: number, over: number, flagged: number, quoted: number, view: DepthView) {
  if (ranked === 0) return "No holding worth $1 or more in this wallet has a CoinGecko coin page.";
  if (assessed === 0) return `None of the ${ranked} ranked holdings has ${view} sell depth to assess.`;
  const more = flagged - over;
  const them = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const stress = more > 0 ? ` ${more} more would be if ${them(more, "its", "their")} largest pool lost its liquidity.` : "";
  if (over === 0 && quoted === 0)
    return `All ${assessed} assessed holdings fit within the ${view} depth of their Solana pools, 2% from the price.${stress}`;
  if (over === 0 && quoted === assessed)
    return `All ${assessed} assessed holdings are larger than the ${view} depth we count in their Solana pools within 2% of the price, but Jupiter quotes each within ${FITS_PCT} of its value.${stress}`;
  if (over === 0)
    return `${assessed - quoted} of ${assessed} assessed holdings fit within the ${view} depth of their Solana pools, 2% from the price. The other ${quoted} ${them(quoted, "is", "are")} larger than that depth, but Jupiter quotes ${them(quoted, "it", "them")} within ${FITS_PCT} of ${them(quoted, "its", "their")} value.${stress}`;
  const sold =
    quoted > 0
      ? ` ${quoted} more ${them(quoted, "is", "are")} by that figure, but Jupiter quotes ${them(quoted, "it", "them")} within ${FITS_PCT} of ${them(quoted, "its", "their")} value.`
      : "";
  return `${over} of ${assessed} assessed holdings are larger than the ${view} depth of their Solana pools within 2% of the price.${sold}${stress}`;
}

/** 4.4×, 183×; past 1,000× the figure says only that the depth is next to nothing. */
const multiple = (x: number) => (x >= 1000 ? "over 1,000×" : times(x));

/** Grey rows in the table's shape while the holdings and their venue maps are read. */
function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true">
      <p className="state" aria-live="polite">
        Reading holdings and the depth of each token&apos;s venues…
      </p>
      <div className="sk-figs" aria-hidden="true">
        <span />
        <span />
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div className="sk-row" key={i}>
          <span style={{ width: "22%" }} />
          <span style={{ width: "10%" }} />
          <span style={{ width: "12%" }} />
          <span style={{ width: "30%" }} />
          <span style={{ width: "10%" }} />
        </div>
      ))}
    </div>
  );
}
