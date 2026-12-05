import { useState, type SubmitEvent } from "react";
import { days, pct, times, usd, usdShort } from "../lib/format.ts";
import { daysToExit, exitRoutes, PARTICIPATION, type ExitRoute } from "../lib/method/exit.ts";
import { saleRatio } from "../lib/method/knockout.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";
import { venueLabel } from "./Headline.tsx";

const PRESETS = [1_000, 10_000, 100_000, 1_000_000];

/**
 * R3: one sale against three routes out (every venue in the view, Solana pools alone, and what is
 * left without the knocked-out venues or, with none, the largest): the share of the depth within
 * 2% it uses, and the days it takes at a tenth of the route's 24h trading. No price.
 */
export function ExitPlan({
  name,
  defaultSale,
  venues,
  ko,
  view,
  sell,
  onSell,
}: {
  name: string;
  /** The sale shown when the URL carries none. */
  defaultSale: number;
  venues: Venue[];
  ko: Set<string>;
  view: DepthView;
  sell: number | null;
  onSell: (usd: number | null) => void;
}) {
  const size = sell ?? defaultSale;
  const gone = venues.filter((v) => ko.has(v.id));
  const knocked = gone.length > 0;
  const [all, pools, without] = exitRoutes(venues, ko);
  const lost = knocked ? (gone.length === 1 ? venueLabel(gone[0]) : `${gone.length} venues`) : venueLabel(venues[0]);
  const rows: { route: ExitRoute; label: string; sub: string }[] = [
    { route: all, label: `All ${view} venues`, sub: `${all.venueCount} venue${all.venueCount === 1 ? "" : "s"}` },
    { route: pools, label: "Solana pools only", sub: "from a wallet, with no exchange account" },
    { route: without, label: `Without ${lost}`, sub: knocked ? "knocked out above" : "if it stopped trading" },
  ];
  return (
    <section className="position" aria-labelledby="exit-h">
      <div className="position-head">
        <h2 id="exit-h">Exit plan</h2>
        <SellInput key={size} size={size} custom={!PRESETS.includes(size)} onSell={(n) => onSell(n === defaultSale ? null : n)} />
      </div>
      <Verdict name={name} size={size} view={view} main={knocked ? without : all} pools={pools} knocked={knocked} hasExchanges={pools.venueCount < all.venueCount} />
      <div className="table-wrap">
        <table className="venues stack checks-table">
          <caption>
            Selling <span className="d">{usd(size)}</span> of {name}, three ways out
          </caption>
          <thead>
            <tr>
              <th>Route</th>
              <th className="num">Depth within 2%</th>
              <th className="num">Sale ÷ depth</th>
              <th className="num">24h trading</th>
              <th className="num">Days at {PARTICIPATION * 100}% of trading</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ route: r, label, sub }) => {
              const d = daysToExit(size, r.volumeUsd);
              return (
                <tr key={r.key} className={knocked && r.key === "without" ? "ko" : undefined}>
                  <td className="lead-cell">
                    {knocked && r.key === "without" && <Hazard />} {label}
                    <span className="sub">{sub}</span>
                  </td>
                  <td className="num dep" data-label="Depth within 2%">
                    {usdShort(r.depthUsd)}
                  </td>
                  <td className="num ratio-cell" data-label="Sale ÷ depth">
                    <Ratio r={saleRatio(size, r.depthUsd)} />
                  </td>
                  <td className="num" data-label="24h trading">
                    {usdShort(r.volumeUsd)}
                  </td>
                  <td className="num end" data-label={`Days at ${PARTICIPATION * 100}% of trading`}>
                    {d === null ? "no trading" : days(d)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="note">
        Above 1× the sale is larger than the depth within 2% of the price, so no price is given. Days assume selling{" "}
        {PARTICIPATION * 100}% of each day&apos;s trading, on the last 24 hours as the venues report them. A static
        what-if.
      </p>
    </section>
  );
}

/** The plan in a sentence or two, on every venue in the view (or, with venues knocked out, on what is left). */
function Verdict({
  name,
  size,
  view,
  main,
  pools,
  knocked,
  hasExchanges,
}: {
  name: string;
  size: number;
  view: DepthView;
  main: ExitRoute;
  pools: ExitRoute;
  knocked: boolean;
  hasExchanges: boolean;
}) {
  const depth = `${view} depth${knocked ? " left" : ""}`;
  const r = saleRatio(size, main.depthUsd);
  const d = daysToExit(size, main.volumeUsd);
  const p = saleRatio(size, pools.depthUsd);
  if (r === null) return <p className="exit-verdict">There is no {depth} for {name} to sell into.</p>;
  return (
    <p className="exit-verdict">
      {r <= 1 ? (
        <>
          A <span className="d">{usdShort(size)}</span> sale fits within 2% of the price: it uses{" "}
          <span className="d">{pct(r, r < 0.1 ? 1 : 0)}</span> of the {depth}.
        </>
      ) : (
        <>
          <Hazard /> A <span className="d">{usdShort(size)}</span> sale is{" "}
          <span className="over">
            <span className="d">{times(r)}</span>
          </span>{" "}
          the {depth},
          so it does not fit within 2% of the price.
          {d !== null && (
            <>
              {" "}
              At {PARTICIPATION * 100}% of a day&apos;s trading it takes {days(d)}.
            </>
          )}
        </>
      )}
      {!knocked && hasExchanges && r <= 1 && (p === null || p > 1) && (
        <>
          {" "}
          {p === null ? (
            "No Solana pool has depth, so all of it needs an exchange account."
          ) : (
            <>
              Through Solana pools alone it is{" "}
              <span className="over">
                <span className="d">{times(p)}</span>
              </span>{" "}
              the depth, so most of it needs an exchange account.
            </>
          )}
        </>
      )}
    </p>
  );
}

function Ratio({ r }: { r: number | null }) {
  if (r === null) return <>no depth</>;
  if (r <= 1) return <span className="d">{pct(r, r < 0.1 ? 1 : 0)}</span>;
  return (
    <span className="over">
      <Hazard /> <span className="d">{times(r)}</span>
    </span>
  );
}

function SellInput({ size, custom, onSell }: { size: number; custom: boolean; onSell: (usd: number) => void }) {
  const [text, setText] = useState(custom ? size.toLocaleString("en-US") : "");
  const [bad, setBad] = useState(false);
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const n = Math.round(Number(text.replace(/[$,\s]/g, "")));
    const ok = Number.isFinite(n) && n > 0;
    setBad(!ok && text.trim() !== "");
    if (ok) onSell(n);
  };
  return (
    <form className="sell-input" onSubmit={submit} noValidate>
      <span className="k" id="sell-k">
        Sale size
      </span>
      <span className="presets" role="group" aria-labelledby="sell-k">
        {PRESETS.map((n) => (
          <button type="button" className="btn" key={n} aria-pressed={!custom && n === size} onClick={() => onSell(n)}>
            {usdShort(n)}
          </button>
        ))}
      </span>
      <input
        id="sell"
        inputMode="numeric"
        placeholder="Other, e.g. 25,000"
        aria-label="Another sale size, USD"
        value={text}
        aria-invalid={bad || undefined}
        aria-describedby={bad ? "sell-error" : undefined}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn">
        Check
      </button>
      {bad && (
        <span id="sell-error" className="field-error" role="alert">
          Enter a dollar amount, like 25,000.
        </span>
      )}
    </form>
  );
}
