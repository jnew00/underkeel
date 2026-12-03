import { useEffect, useState } from "react";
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

  if (!q) return <p>Search by token name, ticker or Solana mint address.</p>;
  if (load.state === "loading") return <p>Searching…</p>;
  if (load.state === "failed") return <p>Could not reach the server. {retry}</p>;
  const res = load.result;
  if (!res.ok) {
    if (res.status === 400) return <p>Search for a name, ticker or mint of up to 100 characters.</p>;
    return (
      <p>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </p>
    );
  }
  if (res.hits.length === 0) {
    return SOLANA_ADDRESS.test(q) ? (
      <p>No CoinGecko coin has the Solana mint {q}.</p>
    ) : (
      <p>No Solana token on CoinGecko matches “{q}”.</p>
    );
  }

  return (
    <>
      <h1>Results for “{q}”</h1>
      <p className="note">Solana tokens only, largest market cap first.</p>
      <ul className="hits">
        {res.hits.map((h) => (
          <li key={h.id}>
            <Link to={`/token/${encodeURIComponent(h.id)}`}>{h.name}</Link> {h.symbol.toUpperCase()}
            {h.marketCapRank !== null && <> · rank {h.marketCapRank}</>} ·{" "}
            <code title={h.mint}>
              {h.mint.slice(0, 4)}…{h.mint.slice(-4)}
            </code>
          </li>
        ))}
      </ul>
      <Attribution />
    </>
  );
}
