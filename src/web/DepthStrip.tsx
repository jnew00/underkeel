import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { StripVenue } from "../lib/api.ts";
import { pct, usd } from "../lib/format.ts";
import type { KnockOut } from "../lib/method/knockout.ts";
import { layout } from "../lib/method/strip.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";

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

/** The token's sell depth within 2% as water, venue by venue; knocked-out venues show as exposed land. */
export function DepthStrip({ venues, ko, result, view }: { venues: Venue[]; ko: Set<string>; result: KnockOut; view: DepthView }) {
  const [ref, width] = useWidth();
  const { total, all } = layout(venues, ko);
  const landPct = total > 0 ? (result.lostUsd / total) * 100 : 0;
  return (
    <figure className="depth" style={{ "--land": `${landPct}%` } as CSSProperties}>
      <figcaption className="depth-head">
        <span>
          <b>{view === "counted" ? "Counted" : "Quoted"} sell depth within 2%</b> <span className="d">{usd(total)}</span> across{" "}
          {venues.length} {venues.length === 1 ? "venue" : "venues"}
        </span>
        <span className="legend" aria-hidden="true">
          <span>
            <i className="sw exchange" />
            Exchange
          </span>
          <span>
            <i className="sw solana_pool" />
            Solana pool
          </span>
          <span>
            <i className="sw land" />
            Knocked out
          </span>
        </span>
      </figcaption>
      <div
        ref={ref}
        className="strip"
        role="img"
        aria-label={`${usd(total)} of ${view} sell depth across ${venues.length} venues; ${usd(result.lostUsd)} knocked out, ${usd(result.survivingUsd)} left`}
      >
        {all.map((c, i) => {
          const share = c.usd / total;
          const px = room(share, width, 11);
          const shore = !c.land && i > 0 && all[i - 1].land;
          return (
            <div
              key={c.key}
              className={`cell ${c.land ? "land" : c.type}${shore ? " shore" : ""}`}
              style={{ flexBasis: `${share * 100}%` }}
              title={`${c.name}${c.land ? " (knocked out)" : ""}: ${usd(c.usd)}, ${pct(share)}`}
            >
              {fits(c.name, px) && px >= 44 && (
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
              )}
            </div>
          );
        })}
      </div>

      <div className="tally">
        <span className="bracket" />
        {result.lostUsd > 0 ? (
          <span className="lost">
            <Hazard /> <span className="d">{usd(result.lostUsd)}</span> knocked out ({pct(result.fractionLost ?? 0)})
          </span>
        ) : (
          <span>Nothing knocked out</span>
        )}
        <span className="left">
          <span className="d">{usd(result.survivingUsd)}</span> left
        </span>
      </div>

    </figure>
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
