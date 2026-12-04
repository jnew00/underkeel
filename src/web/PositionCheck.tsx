import { useState, type FormEvent } from "react";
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
  const without =
    ko.size > 0
      ? { label: gone.length === 1 ? `Without ${venueLabel(gone[0])}` : `Without the ${gone.length} knocked out`, usd: result.survivingUsd }
      : { label: `Without ${venueLabel(top)}`, usd: result.totalUsd - top.sellDepthUsd };
  const cols = [
    { label: `All ${view} depth`, usd: result.totalUsd },
    { label: "Solana pools only", usd: totalDepth(venues.filter((v) => v.type === "solana_pool")) },
    without,
  ];
  const sizes = [...new Set([...SIZES, ...(sell ? [sell] : [])])].sort((a, b) => a - b);
  return (
    <section className="position" aria-label="Position check">
      <div className="position-head">
        <h2>Position check</h2>
        <SellInput sell={sell} onSell={onSell} />
      </div>
      <div className="table-wrap">
        <table className="venues stack checks-table">
          <thead>
            <tr>
              <th>Sale</th>
              {cols.map((c) => (
                <th key={c.label} className="num">
                  {c.label} <span className="d">{usdShort(c.usd)}</span>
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
                  <td key={c.label} className="num" data-label={c.label}>
                    <Ratio r={saleRatio(size, c.usd)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        A share means the sale uses that much of the depth within 2% of the price. Above 1×, the sale is larger than the
        depth and we give no price. Static what-if: in practice some liquidity would move to the venues left.
      </p>
    </section>
  );
}

function Ratio({ r }: { r: number | null }) {
  if (r === null) return <>no depth</>;
  if (r <= 1) return <>uses {pct(r, r < 0.1 ? 1 : 0)}</>;
  return (
    <span className="over">
      <Hazard /> <span className="d">{times(r)}</span>
    </span>
  );
}

function SellInput({ sell, onSell }: { sell: number | null; onSell: (usd: number | null) => void }) {
  const [text, setText] = useState(sell ? String(sell) : "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(text.replace(/[$,\s]/g, "")));
    onSell(Number.isFinite(n) && n > 0 ? n : null);
  };
  return (
    <form className="sell-input" onSubmit={submit}>
      <label htmlFor="sell">Your sale, USD</label>
      <input id="sell" inputMode="numeric" placeholder="25,000" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="btn">
        Check
      </button>
    </form>
  );
}
