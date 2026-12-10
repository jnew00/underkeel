import { useEffect, useState, type ReactNode } from "react";
import type { SearchResult } from "../lib/api.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { Attribution } from "./Attribution.tsx";
import { Link, navigate } from "./router.tsx";

type Load = { state: "loading" } | { state: "done"; result: SearchResult } | { state: "failed" };

/** R1. Opens the token page directly when the query is a mint or names a coin exactly; otherwise lists matches. */
export function SearchPage({ q }: { q: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!q) return;
    const ctrl = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<SearchResult>)
      .then((result) => {
        if (result.ok && result.best) navigate(`/token/${encodeURIComponent(result.best)}`, { replace: true });
        else setLoad({ state: "done", result });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [q, attempt]);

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

  const state = (children: ReactNode) => (
    <div className="sheet solo">
      <p className="state">{children}</p>
    </div>
  );
  if (!q) return state("Search by token name, ticker or Solana mint address.");
  if (load.state === "loading") return state("Searching…");
  if (load.state === "failed") return state(<>Could not reach the server. {retry}</>);
  const res = load.result;
  if (!res.ok) {
    if (res.status === 400) return state("Search for a name, ticker or mint of up to 100 characters.");
    if (res.status === 429) return state(<>Too many lookups in the last minute. Wait a minute, then {retry}</>);
    if (res.budget) return state(<>Underkeel has used its CoinGecko call allowance for now. Try again within the hour.</>);
    return state(
      <>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </>,
    );
  }
  if (res.hits.length === 0) {
    return state(SOLANA_ADDRESS.test(q) ? <>No CoinGecko coin has the Solana mint {q}.</> : <>No Solana token on CoinGecko matches “{q}”.</>);
  }

  return (
    <div className="sheet solo">
      <h1 className="cartouche">Results for “{q}”</h1>
      <p className="note">Solana tokens only, largest market cap first.</p>
      <div className="table-wrap">
        <table className="venues hits" aria-label={`Solana tokens matching ${q}`}>
          <thead>
            <tr>
              <th>Token</th>
              <th>Ticker</th>
              <th className="num">Market cap rank</th>
              <th>Solana mint</th>
            </tr>
          </thead>
          <tbody>
            {res.hits.map((h) => (
              <tr key={h.id}>
                <td>
                  <Link to={`/token/${encodeURIComponent(h.id)}`}>{h.name}</Link>
                </td>
                <td>{h.symbol.toUpperCase()}</td>
                <td className="num">{h.marketCapRank ?? "–"}</td>
                <td>
                  <code title={h.mint}>
                    {h.mint.slice(0, 4)}…{h.mint.slice(-4)}
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Attribution />
    </div>
  );
}
