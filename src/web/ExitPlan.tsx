import { useEffect, useRef, useState, type CSSProperties } from "react";
import { days, pct, times, usd, usdShort } from "../lib/format.ts";
import { daysToExit, exitRoutes, PARTICIPATION, type ExitRoute } from "../lib/method/exit.ts";
import { saleRatio } from "../lib/method/knockout.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";
import { venueLabel } from "./Headline.tsx";
import { REFERENCE_SALE_USD, useSaleQuote, type SaleQuote } from "./sellNow.ts";

/**
 * R3: one sale against three routes out (every venue in the view, Solana pools alone, and what is
 * left without the knocked-out venues or, with none, the largest): the share of the depth within
 * 2% it uses, and the days it takes at a tenth of the route's 24h trading. The only price is a
 * live Jupiter quote for the sale.
 */
export function ExitPlan({
  name,
  mint,
  size,
  settled,
  held,
  venues,
  ko,
  view,
  onDraft,
  onSell,
}: {
  name: string;
  /** The token's Solana mint, for the Jupiter quote; null when not known. */
  mint: string | null;
  /** The sale drawn: follows the slider as it moves. */
  size: number;
  /** The sale in the URL (or the default): the one quoted on Jupiter. */
  settled: number;
  /** The reader's holding, when they came from a wallet. */
  held: number | null;
  venues: Venue[];
  ko: Set<string>;
  view: DepthView;
  onDraft: (usd: number) => void;
  onSell: (usd: number) => void;
}) {
  const quote = useSaleQuote(mint, settled);
  const gone = venues.filter((v) => ko.has(v.id));
  const knocked = gone.length > 0;
  const [all, pools, without] = exitRoutes(venues, ko);
  const lost = knocked ? (gone.length === 1 ? venueLabel(gone[0]) : `${gone.length} venues`) : venueLabel(venues[0]);
  const rows: { route: ExitRoute; label: string; title: string }[] = [
    { route: all, label: `All ${view} venues`, title: `${all.venueCount} venue${all.venueCount === 1 ? "" : "s"}` },
    { route: pools, label: "Solana pools only", title: "From a wallet, with no exchange account" },
    { route: without, label: `Without ${lost}`, title: knocked ? "Knocked out in the chart" : "If it stopped trading" },
  ];
  const main = knocked ? without : all;
  return (
    <section className="position" aria-labelledby="exit-h">
      <h2 id="exit-h" className="kicker">
        Your sale
      </h2>
      <SaleControl size={size} held={held} depth={main.depthUsd} onDraft={onDraft} onSell={onSell} />
      <Verdict size={size} view={view} main={main} knocked={knocked} />
      {quote && <QuoteLine size={settled} quote={size === settled ? quote : { state: "quoting" }} />}
      <div className="table-wrap">
        <table className="venues stack routes" aria-label={`Selling ${usd(size)} of ${name}, three ways out`}>
          <thead>
            <tr>
              <th>Route</th>
              <th className="num">Depth within 2%</th>
              <th className="num">Sale ÷ depth</th>
              <th className="num" title={`Selling ${PARTICIPATION * 100}% of each day's trading`}>
                Days at {PARTICIPATION * 100}%
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ route: r, label, title }) => {
              const d = daysToExit(size, r.volumeUsd);
              return (
                <tr key={r.key} className={knocked && r.key === "without" ? "ko" : undefined}>
                  <td className="lead-cell" title={title}>
                    {knocked && r.key === "without" && <Hazard />} {label}
                  </td>
                  <td className="num dep" data-label="Depth within 2%">
                    {usdShort(r.depthUsd)}
                  </td>
                  <td className="num ratio-cell" data-label="Sale ÷ depth">
                    <Ratio r={saleRatio(size, r.depthUsd)} />
                  </td>
                  <td className="num end" data-label={`Days at ${PARTICIPATION * 100}% of trading`} title={`24h trading: ${usdShort(r.volumeUsd)}`}>
                    {d === null ? "no trading" : days(d)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="note">
        Past 2% the order books are not known, so the table gives no price. Days assume selling {PARTICIPATION * 100}% of
        each day&apos;s trading, on the last 24 hours.
      </p>
    </section>
  );
}

/** Whether the sale fits, on every venue in the view (or, with venues knocked out, on what is left). */
function Verdict({ size, view, main, knocked }: { size: number; view: DepthView; main: ExitRoute; knocked: boolean }) {
  const depth = `${view} depth${knocked ? " left" : ""}`;
  const r = saleRatio(size, main.depthUsd);
  if (r === null) return <p className="exit-verdict">There is no {depth} to sell into.</p>;
  return (
    <p className="exit-verdict">
      {r <= 1 ? (
        <>
          <b>Fits within 2% of the price.</b> It uses <span className="d">{pct(r, r < 0.1 ? 1 : 0)}</span> of the {depth}.
        </>
      ) : (
        <>
          <span className="over">
            <Hazard /> Does not fit within 2% of the price.
          </span>{" "}
          It is{" "}
          <span className="over">
            <span className="d">{times(r)}</span>
          </span>{" "}
          the {depth}.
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

// The slider is a log scale from $1 to $10M, so a $70 holding and a $1M sale are both reachable.
const SCALE_DECADES = 7;
const STEPS = 100; // slider positions per ×10
const MAX_POS = SCALE_DECADES * STEPS;
const toPos = (usd: number) => Math.min(MAX_POS, Math.max(0, Math.round(STEPS * Math.log10(usd))));
/** Two significant figures: $69, $2,300, $150,000. */
const fromPos = (pos: number) => Math.max(1, Math.round(Number((10 ** (pos / STEPS)).toPrecision(2))));

/**
 * The sale: a figure to type, and a slider whose track is water up to the depth within 2% and land
 * past it. The holding the reader came from and the depth are marked on it; each sets the sale.
 * Dragging redraws the plan (`onDraft`); letting go puts the sale in the URL (`onSell`).
 */
function SaleControl({
  size,
  held,
  depth,
  onDraft,
  onSell,
}: {
  size: number;
  held: number | null;
  depth: number;
  onDraft: (usd: number) => void;
  onSell: (usd: number) => void;
}) {
  const [pos, setPos] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const range = useRef<HTMLInputElement>(null);
  const commit = useRef(onSell);
  commit.current = onSell;
  // React's onChange fires on every step of a drag; the DOM's change event fires once, on release.
  useEffect(() => {
    const el = range.current!;
    const done = () => {
      setPos(null);
      commit.current(fromPos(Number(el.value)));
    };
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);
  const apply = () => {
    if (text === null) return;
    const n = Math.round(Number(text.replace(/[$,\s]/g, "")));
    const ok = Number.isFinite(n) && n > 0;
    setBad(!ok && text.trim() !== "");
    setText(null);
    if (ok && n !== size) onSell(n);
  };
  const marks = [
    ...(held ? [{ key: "held", side: "above", usd: held, label: "Your holding" }] : []),
    ...(depth >= 1 ? [{ key: "depth", side: "below", usd: Math.round(depth), label: "Depth within 2%" }] : []),
  ];
  return (
    <div className="sale">
      <div className="sale-row">
        <label className="k" htmlFor="sell">
          Sale size
        </label>
        <span className="sale-field">
          <span aria-hidden="true">$</span>
          <input
            id="sell"
            inputMode="numeric"
            autoComplete="off"
            value={text ?? size.toLocaleString("en-US")}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? "sell-error" : undefined}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setText(e.target.value)}
            onBlur={apply}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </span>
        {bad && (
          <span id="sell-error" className="field-error" role="alert">
            Enter a dollar amount, like 25,000.
          </span>
        )}
      </div>
      <div className="sale-scale">
        <span>$1</span>
        <div className="sale-track" style={{ "--fit": depth >= 1 ? toPos(depth) / MAX_POS : 0 } as CSSProperties}>
          <input
            ref={range}
            type="range"
            min={0}
            max={MAX_POS}
            step={1}
            value={pos ?? toPos(size)}
            aria-label="Sale size, $1 to $10M"
            aria-valuetext={usd(size)}
            onChange={(e) => {
              const p = Number(e.target.value);
              setPos(p);
              onDraft(fromPos(p));
            }}
          />
          {marks.map((m) => {
            const at = toPos(m.usd) / MAX_POS;
            return (
              <button
                type="button"
                key={m.key}
                className={`mark ${m.side}${at < 0.2 ? " start" : at > 0.8 ? " end" : ""}`}
                style={{ "--at": at } as CSSProperties}
                aria-pressed={size === m.usd}
                onClick={() => onSell(m.usd)}
              >
                {m.label} <span className="d">{usdShort(m.usd)}</span>
              </button>
            );
          })}
        </div>
        <span>$10M</span>
      </div>
    </div>
  );
}

/** A quote this far under the reference price is marked, as on the wallet. */
const QUOTE_GAP = 0.25;

/** What the sale returns on Jupiter now, against the price a $20 sale gets. A measurement, through Solana pools only. */
function QuoteLine({ size, quote }: { size: number; quote: SaleQuote }) {
  const body = () => {
    if (quote.state === "quoting") return <>asking what {usdShort(size)} returns…</>;
    if (quote.state === "failed") return <>the quote could not be read.</>;
    if (quote.state === "unsellable")
      return (
        <span className="over">
          <Hazard /> no route, even for ${REFERENCE_SALE_USD}.
        </span>
      );
    if (quote.state === "none")
      return (
        <>
          <span className="over">
            <Hazard /> no route for a {usdShort(size)} sale.
          </span>{" "}
          Try a smaller one.
        </>
      );
    const short = 1 - quote.usd / size;
    return (
      <>
        returns <b>{usdShort(quote.usd)}</b>,{" "}
        {Math.abs(short) < 0.001 ? (
          "the price"
        ) : (
          <span className={short > QUOTE_GAP ? "over" : undefined}>
            {short > QUOTE_GAP && <Hazard />} {pct(Math.abs(short), Math.abs(short) < 0.1 ? 1 : 0)} {short > 0 ? "under" : "over"} the price
          </span>
        )}{" "}
        a ${REFERENCE_SALE_USD} sale gets.
      </>
    );
  };
  return (
    <p className="exit-quote" aria-live="polite">
      Jupiter, now: {body()} <span className="src">Live quote, Solana pools only.</span>
    </p>
  );
}
