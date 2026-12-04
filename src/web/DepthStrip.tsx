import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { StripVenue } from "../lib/api.ts";
import { pct, usd } from "../lib/format.ts";
import { costToSell, type KnockOut } from "../lib/method/knockout.ts";
import type { DepthView, Venue } from "../lib/method/venues.ts";
import { Hazard } from "./Hazard.tsx";

const SALE_SIZES = [10_000, 100_000];
/** Venues under this share of the total are grouped by side (land or water) and type. */
const GROUP_BELOW = 0.02;

interface Cell {
  key: string;
  name: string;
  type: Venue["type"];
  usd: number;
  land: boolean;
}

function cells(venues: StripVenue[], land: boolean, total: number): Cell[] {
  const out: Cell[] = [];
  const small: Record<Venue["type"], StripVenue[]> = { exchange: [], solana_pool: [] };
  for (const v of venues) {
    if (v.sellDepthUsd / total >= GROUP_BELOW) out.push({ key: v.id, name: v.name, type: v.type, usd: v.sellDepthUsd, land });
    else small[v.type].push(v);
  }
  for (const type of ["exchange", "solana_pool"] as const) {
    const vs = small[type];
    if (vs.length === 1) out.push({ key: vs[0].id, name: vs[0].name, type, usd: vs[0].sellDepthUsd, land });
    if (vs.length > 1) {
      out.push({
        key: `${land ? "land" : "water"}-${type}`,
        name: `${vs.length} more ${type === "exchange" ? "exchanges" : "Solana pools"}`,
        type,
        usd: vs.reduce((a, v) => a + v.sellDepthUsd, 0),
        land,
      });
    }
  }
  return out;
}

/** Knocked-out venues first, as land, then the water that is left. */
function layout(venues: StripVenue[], ko: Set<string>) {
  const total = venues.reduce((a, v) => a + v.sellDepthUsd, 0);
  const land = cells(
    venues.filter((v) => ko.has(v.id)),
    true,
    total,
  );
  return { total, all: [...land, ...cells(venues.filter((v) => !ko.has(v.id)), false, total)] };
}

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

/** Content width of a cell: the strip's flex-grow shares out what is left after every cell's padding and border. */
const room = (share: number, width: number, cells: number, pad: number) => share * Math.max(0, width - cells * pad);
// Source Sans 3 at 12px semibold runs up to about 7px a character.
const fits = (text: string, px: number) => px >= text.length * 7 + 2;

/** The token's ±2% sell depth as water, venue by venue; knocked-out venues show as exposed land. */
export function DepthStrip({ venues, ko, result, view }: { venues: Venue[]; ko: Set<string>; result: KnockOut; view: DepthView }) {
  const [ref, width] = useWidth();
  const { total, all } = layout(venues, ko);
  const landPct = total > 0 ? (result.lostUsd / total) * 100 : 0;
  return (
    <figure className="depth" style={{ "--land": `${landPct}%` } as CSSProperties}>
      <figcaption className="depth-head">
        <span>
          <b>{view === "trusted" ? "Trusted" : "Reported"} ±2% sell depth</b> <span className="d">{usd(total)}</span> across{" "}
          {venues.length} venues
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
          const px = room(share, width, all.length, 11);
          const shore = !c.land && i > 0 && all[i - 1].land;
          return (
            <div
              key={c.key}
              className={`cell ${c.land ? "land" : c.type}${shore ? " shore" : ""}`}
              style={{ flexGrow: share }}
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

      {SALE_SIZES.map((size) => (
        <Draft key={size} size={size} surviving={result.survivingUsd} water={total > 0 ? result.survivingUsd / total : 0} />
      ))}
    </figure>
  );
}

/**
 * One sale drawn to scale against the surviving water. A sale that clears is a keel line from the
 * shore. One larger than the depth left is drawn from the far edge back over the land, the water's
 * width once per multiple, and breaks at the chart's edge when it runs off it.
 */
function Draft({ size, surviving, water }: { size: number; surviving: number; water: number }) {
  const c = costToSell(size, surviving);
  const aground = c.kind !== "estimate";
  const offChart = c.kind === "exceeds" && c.multiple * water > 1;
  return (
    <div className={`draft${aground ? " aground" : ""}`}>
      <p className="draft-key">
        <span>
          <b>
            Sell <span className="d">{usd(size)}</span>
          </b>{" "}
          <span className="impact">
            {c.kind === "estimate" ? (
              `about ${c.impactPct.toFixed(2)}% price impact`
            ) : c.kind === "exceeds" ? (
              <>
                <Hazard /> <span className="d">{c.multiple.toFixed(1)}×</span> the depth left, no price estimate
              </>
            ) : (
              "no depth left"
            )}
          </span>
        </span>
      </p>
      <div className="track" aria-hidden="true">
        <span className="channel" />
        {c.kind === "estimate" && <span className="keel" style={{ width: `calc((100% - var(--land)) * ${size / surviving})` }} />}
        {c.kind === "exceeds" && (
          <>
            <span className="keel run" style={{ width: `calc((100% - var(--land)) * ${c.multiple})` }} />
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
            style={{ flexGrow: share }}
            title={`${c.name}: ${usd(c.usd)}, ${pct(share)}`}
          >
            {fits(`${c.name} ${(share * 100).toFixed(0)}%`, room(share, width, all.length, 13)) && (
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
