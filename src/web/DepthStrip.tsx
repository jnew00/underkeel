import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { StripVenue } from "../lib/api.ts";
import { pct, times, usd } from "../lib/format.ts";
import { saleRatio, type KnockOut } from "../lib/method/knockout.ts";
import { layout } from "../lib/method/strip.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { Hazard } from "./Hazard.tsx";
import { Link } from "./router.tsx";

/** Width of an element in CSS pixels, so labels print only where they fit. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Room for a cell's label: its share of the strip, less its border and the label's padding. */
const room = (share: number, width: number, pad: number) => share * width - pad;
// Source Sans 3 at 12px semibold runs up to about 7px a character.
const fits = (text: string, px: number) => px >= text.length * 7 + 2;

/**
 * The token's sell depth within 2% as water, venue by venue; knocked-out venues show as exposed land.
 * Each venue's cell knocks it out or restores it. Under the strip, the reader's sale is drawn
 * against the depth left.
 */
export function DepthStrip({
  venues,
  ko,
  result,
  view,
  toggle,
  sale,
  help,
}: {
  venues: Venue[];
  ko: Set<string>;
  result: KnockOut;
  view: DepthView;
  toggle: (id: string) => string;
  sale: number;
  help: ReactNode;
}) {
  const [ref, width] = useWidth();
  const [helpOpen, setHelpOpen] = useState(false);
  const { total, all } = layout(venues, ko);
  const ids = new Set(venues.map((v) => v.id));
  const gone = venues.filter((v) => ko.has(v.id));
  const landPct = total > 0 ? (result.lostUsd / total) * 100 : 0;
  return (
    <figure className="depth" style={{ "--land": `${landPct}%` } as CSSProperties}>
      <figcaption className="depth-head">
        <span>
          <b>{view === "counted" ? "Counted" : "Quoted"} depth by venue</b>, {venues.length}{" "}
          {venues.length === 1 ? "venue" : "venues"}
          <button type="button" className="linkish" aria-expanded={helpOpen} onClick={() => setHelpOpen((o) => !o)}>
            How to read this chart
          </button>
        </span>
        <span className="legend">
          <span aria-hidden="true">
            <i className="sw exchange" />
            Exchange
          </span>
          <span aria-hidden="true">
            <i className="sw solana_pool" />
            Solana pool
          </span>
          <span aria-hidden="true">
            <i className="sw land" />
            Knocked out
          </span>
          <Attribution />
        </span>
      </figcaption>
      {helpOpen && <div className="chart-help">{help}</div>}
      <div
        ref={ref}
        className="strip"
        role="group"
        aria-label={`${usd(total)} of ${view} sell depth across ${venues.length} venues; ${usd(result.lostUsd)} knocked out, ${usd(result.survivingUsd)} left. Each venue knocks out or restores.`}
      >
        {all.map((c, i) => {
          const share = c.usd / total;
          const px = room(share, width, 11);
          const shore = !c.land && i > 0 && all[i - 1].land;
          const className = `cell ${c.land ? "land" : c.type}${shore ? " shore" : ""}`;
          const title = `${c.name}${c.land ? " (knocked out)" : ""}: ${usd(c.usd)}, ${pct(share)}`;
          const label = fits(c.name, px) && px >= 44 && (
            <>
              <span className="n">
                {c.name}
                {c.land && fits(`${c.name} · knocked out`, px) && " · knocked out"}
              </span>
              <span className="v d">
                {(share * 100).toFixed(1)}
                <small>%</small>
              </span>
            </>
          );
          const style = { flexBasis: `${share * 100}%` };
          return ids.has(c.key) ? (
            <Link
              key={c.key}
              to={toggle(c.key)}
              className={className}
              style={style}
              title={`${title}. ${c.land ? "Restore" : "Knock out"}`}
              aria-label={`${c.land ? "Restore" : "Knock out"} ${c.name}, ${pct(share)}`}
            >
              {label}
            </Link>
          ) : (
            <div key={c.key} className={className} style={style} title={title}>
              {label}
            </div>
          );
        })}
      </div>

      <div className={`tally${ko.size > 0 ? " on" : ""}`}>
        <span className="bracket" />
        {result.lostUsd > 0 ? (
          <>
            <span className="lost">
              <Hazard /> <span className="d">{usd(result.lostUsd)}</span> knocked out
            </span>
            <span className="left">
              Without {gone.length === 1 ? gone[0].name : `${gone.length} venues`}, <span className="d">{usd(result.survivingUsd)}</span>{" "}
              is left, {pct(1 - (result.fractionLost ?? 0), 0)} of {view} depth
            </span>
          </>
        ) : (
          <span className="hint">Click a venue to knock it out and see what is left.</span>
        )}
      </div>

      <Draft size={sale} surviving={result.survivingUsd} water={total > 0 ? result.survivingUsd / total : 0} knocked={ko.size > 0} />
    </figure>
  );
}

/**
 * The reader's sale drawn to scale against the water left. A sale that fits is a keel line from the
 * shore. One larger than the depth left runs from the far edge back over the land, the water's width
 * once per multiple, and breaks at the chart's edge when it runs off it.
 */
function Draft({ size, surviving, water, knocked }: { size: number; surviving: number; water: number; knocked: boolean }) {
  const r = saleRatio(size, surviving);
  const aground = r === null || r > 1;
  const offChart = r !== null && r * water > 1;
  return (
    <div className={`draft${aground ? " aground" : ""}`}>
      <p className="draft-key">
        <b>
          Sell <span className="d">{usd(size)}</span>
        </b>{" "}
        <span className="impact">
          {r === null ? (
            "no depth left"
          ) : r <= 1 ? (
            <>
              uses <span className="d">{pct(r, r < 0.1 ? 1 : 0)}</span> of the depth {knocked ? "left" : "shown"}
            </>
          ) : (
            <>
              <Hazard /> <span className="d">{times(r)}</span> the depth {knocked ? "left" : "shown"}: runs aground, no price
            </>
          )}
        </span>
      </p>
      <div className="track" aria-hidden="true">
        <span className="channel" />
        {r !== null && r <= 1 && <span className="keel" style={{ width: `calc((100% - var(--land)) * ${r})` }} />}
        {r !== null && r > 1 && (
          <>
            <span className="keel run" style={{ width: `calc((100% - var(--land)) * ${r})` }} />
            <span className="shore-tick" />
            {offChart && (
              <svg className="break" viewBox="0 0 14 16">
                <path d="M2 14 8 2M6 14 12 2" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** A small strip for the home page examples and leaderboard rows, with the top venue knocked out as land. */
export function MiniStrip({ venues, ko }: { venues: StripVenue[]; ko: Set<string> }) {
  const [ref, width] = useWidth();
  const { total, all } = layout(venues, ko);
  return (
    <div ref={ref} className="strip mini" aria-hidden="true">
      {all.map((c, i) => {
        const share = c.usd / total;
        const shore = !c.land && i > 0 && all[i - 1].land;
        return (
          <div
            key={c.key}
            className={`cell ${c.land ? "land" : c.type}${shore ? " shore" : ""}`}
            style={{ flexBasis: `${share * 100}%` }}
            title={`${c.name}: ${usd(c.usd)}, ${pct(share)}`}
          >
            {fits(`${c.name} ${(share * 100).toFixed(0)}%`, room(share, width, 13)) && (
              <span className="n">
                {c.name} <span className="d">{(share * 100).toFixed(0)}%</span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
