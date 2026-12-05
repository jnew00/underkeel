import { useState, type SubmitEvent } from "react";
import { pct, times, usd, usdShort } from "../lib/format.ts";
import { saleRatio, type KnockOut } from "../lib/method/knockout.ts";
import { totalDepth, type DepthView, type Venue } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";
import { venueLabel } from "./Headline.tsx";

const SIZES = [10_000, 100_000];

/**
 * R3: each sale as a share or multiple of three depths: everything in the view, Solana pools
 * alone, and what is left without the knocked-out venues (or, with none, the largest). No price.
 */
export function PositionCheck({
  venues,
  result,
  ko,
  view,
  sell,
  onSell,
}: {
  venues: Venue[];
  result: KnockOut;
  ko: Set<string>;
  view: DepthView;
  sell: number | null;
  onSell: (usd: number | null) => void;
}) {
  const top = venues[0];
  const gone = venues.filter((v) => ko.has(v.id));
  const knocked = gone.length > 0;
  const cols = [
    { key: "all", label: `All ${view} depth`, sub: null, usd: result.totalUsd },
    { key: "pools", label: "Solana pools only", sub: null, usd: totalDepth(venues.filter((v) => v.type === "solana_pool")) },
    knocked
      ? {
          key: "without",
          label: "Without the knocked out",
          sub: gone.length === 1 ? venueLabel(gone[0]) : `${gone.length} venues`,
          usd: result.survivingUsd,
        }
      : { key: "without", label: "Without the top venue", sub: venueLabel(top), usd: result.totalUsd - top.sellDepthUsd },
  ];
  const sizes = [...new Set([...SIZES, ...(sell ? [sell] : [])])].sort((a, b) => a - b);
  return (
    <section className="position" aria-labelledby="position-h">
      <div className="position-head">
        <h2 id="position-h">Position check</h2>
        <SellInput sell={sell} onSell={onSell} />
      </div>
      <div className="table-wrap">
        <table className="venues stack checks-table">
          <caption>Share of each depth a sale would use</caption>
          <thead>
            <tr>
              <th>Sale</th>
              {cols.map((c) => (
                <th key={c.key} className={`num${knocked && c.key === "without" ? " ko" : ""}`}>
                  {knocked && c.key === "without" && <Hazard />} {c.label}
                  {c.sub && <span className="sub">{c.sub}</span>}
                  <span className="d">{usdShort(c.usd)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizes.map((size) => (
              <tr key={size} className={size === sell ? "mine" : undefined}>
                <td className="lead-cell">
                  <span className="d">{usd(size)}</span>
                  {size === sell && " (yours)"}
                </td>
                {cols.map((c) => (
                  <td
                    key={c.key}
                    className={`num ratio-cell${knocked && c.key === "without" ? " ko" : ""}`}
                    data-label={c.sub ? `${c.label}, ${c.sub}` : c.label}
                  >
                    <Ratio r={saleRatio(size, c.usd)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">Above 1× the sale is larger than the depth, so no price is given. A static what-if.</p>
    </section>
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

function SellInput({ sell, onSell }: { sell: number | null; onSell: (usd: number | null) => void }) {
  const [text, setText] = useState(sell ? sell.toLocaleString("en-US") : "");
  const [bad, setBad] = useState(false);
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const n = Math.round(Number(text.replace(/[$,\s]/g, "")));
    const ok = Number.isFinite(n) && n > 0;
    setBad(!ok && text.trim() !== "");
    if (ok || text.trim() === "") onSell(ok ? n : null);
  };
  const clear = () => {
    setText("");
    setBad(false);
    onSell(null);
  };
  return (
    <form className="sell-input" onSubmit={submit} noValidate>
      <label htmlFor="sell">Your sale, USD</label>
      <input
        id="sell"
        inputMode="numeric"
        placeholder="e.g. 25,000"
        value={text}
        aria-invalid={bad || undefined}
        aria-describedby={bad ? "sell-error" : undefined}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn">
        Check
      </button>
      {sell !== null && (
        <button type="button" className="linkish" onClick={clear}>
          Clear
        </button>
      )}
      {bad && (
        <span id="sell-error" className="field-error" role="alert">
          Enter a dollar amount, like 25,000.
        </span>
      )}
    </form>
  );
}
