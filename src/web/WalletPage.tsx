import { useEffect, useState, type FormEvent } from "react";
import type { WalletReport } from "../lib/api.ts";
import { pct, usd, usdShort, utc } from "../lib/format.ts";
import type { DepthView } from "../lib/method/venues.ts";
import { rankHoldings, type HoldingRow, type WalletSort } from "../lib/method/wallet.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { Attribution } from "./Attribution.tsx";
import { Link, navigate } from "./router.tsx";
import { connectAddress, useSolanaWallets } from "./wallets.ts";

type Load = { state: "loading" } | { state: "done"; report: WalletReport } | { state: "failed" };

/** R5: holdings ranked by position ÷ the depth left after losing each token's top venue. */
export function WalletPage({ address, search }: { address: string; search: URLSearchParams }) {
  return (
    <>
      <h1>Wallet</h1>
      <WalletInput initial={address} />
      {address &&
        (SOLANA_ADDRESS.test(address) ? (
          <Holdings key={address} address={address} search={search} />
        ) : (
          <p>Not a Solana address: {address}</p>
        ))}
    </>
  );
}

function WalletInput({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const wallets = useSolanaWallets();
  const submit = (e: FormEvent) => {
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
    <form className="search wallet-input" onSubmit={submit}>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Paste a Solana wallet address"
        aria-label="Solana wallet address"
        spellCheck={false}
      />
      <button type="submit">Show holdings</button>
      {wallets.map((w, i) => (
        <button type="button" key={w.name} onClick={() => connect(i)}>
          <img src={w.icon} alt="" width={16} height={16} /> Connect {w.name}
        </button>
      ))}
      {wallets.length === 0 && <span className="note">No Solana wallet extension found; paste an address instead.</span>}
      {error && <span className="note">{error}</span>}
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
  if (load.state === "loading") return <p>Reading holdings and venue depth…</p>;
  if (load.state === "failed") return <p>Could not reach the server. {retry}</p>;
  const res = load.report;
  if (!res.ok) {
    if (res.status === 400 || res.status === 404) return <p>CoinGecko has no Solana holdings for {address}.</p>;
    return (
      <p>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </p>
    );
  }

  const view: DepthView = search.get("view") === "reported" ? "reported" : "trusted";
  const sort: WalletSort = search.get("sort") === "dependence" ? "dependence" : "exit";
  const href = (next: { view?: DepthView; sort?: WalletSort }) => {
    const q = new URLSearchParams();
    if ((next.view ?? view) !== "trusted") q.set("view", next.view ?? view);
    if ((next.sort ?? sort) !== "exit") q.set("sort", next.sort ?? sort);
    const s = q.toString();
    return `/wallet/${address}${s ? `?${s}` : ""}`;
  };
  const rows = rankHoldings(res.holdings, view, sort);
  const flagged = rows.filter((r) => r.flagged).length;
  const assessed = rows.filter((r) => r.exitRatio !== null).length;
  const noCoin = res.unranked.filter((u) => u.reason === "no_coin").length;
  const overLimit = res.unranked.length - noCoin;

  return (
    <>
      <section className="headline">
        <p className="lead">{summary(rows.length, assessed, flagged, view)}</p>
        {assessed > 0 && assessed < rows.length && (
          <p>{rows.length - assessed} more could not be assessed: no venue depth for them in this view.</p>
        )}
        <p className="note">
          Position ÷ surviving depth: above 1 means selling the whole position would take more than everything left
          within 2% of the price. Fetched {utc(res.fetchedAt)}.
        </p>
      </section>

      <p className="controls">
        Depth: {view === "trusted" ? <strong>trusted</strong> : <Link to={href({ view: "trusted" })}>trusted</Link>} ·{" "}
        {view === "reported" ? <strong>reported</strong> : <Link to={href({ view: "reported" })}>reported</Link>}
        <br />
        Rank by:{" "}
        {sort === "exit" ? <strong>position ÷ surviving depth</strong> : <Link to={href({ sort: "exit" })}>position ÷ surviving depth</Link>} ·{" "}
        {sort === "dependence" ? (
          <strong>dependence on one venue</strong>
        ) : (
          <Link to={href({ sort: "dependence" })}>dependence on one venue</Link>
        )}
      </p>

      {rows.length > 0 && (
        <table className="venues holdings">
          <thead>
            <tr>
              <th>Token</th>
              <th className="num">Value</th>
              <th>Top venue</th>
              <th className="num">Its share</th>
              <th className="num">Score</th>
              <th className="num">Surviving depth</th>
              <th className="num">Position ÷ surviving</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <HoldingLine key={r.holding.coinId} r={r} view={view} />
            ))}
          </tbody>
        </table>
      )}
      <Attribution />

      {(res.unranked.length > 0 || res.unread > 0) && (
        <details>
          <summary>
            Not ranked: {res.unranked.length} holding(s)
            {noCoin > 0 && `, ${noCoin} with no CoinGecko coin`}
            {overLimit > 0 && `, ${overLimit} past the ${res.holdings.length} largest`}
            {res.unread > 0 && `; ${res.unread} smaller holding(s) not read`}
          </summary>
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
                  <td>{u.reason === "no_coin" ? "no CoinGecko coin" : "past the ranking limit"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <p className="note">Holdings under $1 and SOL itself are not read. Static what-if: in practice some liquidity would move to the surviving venues.</p>
    </>
  );
}

function HoldingLine({ r, view }: { r: HoldingRow; view: DepthView }) {
  const { holding: hd, h } = r;
  const q = new URLSearchParams();
  if (view === "reported") q.set("view", "reported");
  if (h?.top) q.set("ko", h.top.id);
  const qs = q.toString();
  const token = (
    <td>
      <Link to={`/token/${encodeURIComponent(hd.coinId)}${qs ? `?${qs}` : ""}`}>
        {hd.symbol.toUpperCase()}
      </Link>{" "}
      <span className="note">
        {hd.name}
        {hd.partial && " (ticker limit reached, depth may be incomplete)"}
      </span>
    </td>
  );
  const value = <td className="num">{hd.valueUsd !== null ? usdShort(hd.valueUsd) : "–"}</td>;
  if (!h || !h.top || !h.dependence) {
    return (
      <tr>
        {token}
        {value}
        <td colSpan={5} className="note">
          {h ? `no ${view} venue reports ±2% depth` : "venue data unavailable"}
        </td>
      </tr>
    );
  }
  return (
    <tr className={r.flagged ? "flagged" : undefined}>
      {token}
      {value}
      <td>{h.top.name}</td>
      <td className="num">{pct(h.dependence.topShare, 0)}</td>
      <td className="num">
        <span className={`label ${h.dependence.label}`}>{Math.round(h.dependence.score)}</span>
      </td>
      <td className="num">{usdShort(h.survivingUsd)}</td>
      <td className="num">
        {r.exitRatio === Infinity ? "nothing left" : r.exitRatio !== null ? `${ratio(r.exitRatio)}×` : "–"}
      </td>
    </tr>
  );
}

function summary(ranked: number, assessed: number, flagged: number, view: DepthView) {
  if (ranked === 0) return "No holding worth $1 or more in this wallet has a CoinGecko coin page.";
  if (assessed === 0) return `None of the ${ranked} ranked holdings has ${view} ±2% depth to assess.`;
  if (flagged === 0) return `All ${assessed} assessed holdings are smaller than the ${view} sell depth left if their top venue went away.`;
  return `${flagged} of ${assessed} assessed holdings are larger than the ${view} sell depth left if their top venue went away.`;
}

const ratio = (x: number) => (x >= 10 ? Math.round(x).toLocaleString("en-US") : x >= 0.01 ? x.toFixed(2) : "<0.01");
