import { useEffect, useState, type PointerEvent } from "react";
import type { HistoryReport, HistorySeries, VenueEvent } from "../lib/api.ts";
import { pct, usd, usdShort } from "../lib/format.ts";
import { depthDrops, type DepthDrop } from "../lib/method/history.ts";
import type { DepthView } from "../lib/method/venues.ts";
import { useWidth } from "./DepthStrip.tsx";
import { Hazard } from "./Hazard.tsx";

type Load = { state: "loading" } | { state: "done"; report: HistoryReport } | { state: "failed" };

const HOUR = 3_600_000;
const PER_VENUE = 8;

// One request per coin a minute, shared: the token page asks for the history as it asks for the
// token, and this section, which mounts once the token has loaded, takes the same answer.
const HISTORY_TTL_MS = 60_000;
const asked = new Map<string, { at: number; report: Promise<HistoryReport> }>();

export function historyOnce(id: string): Promise<HistoryReport> {
  const hit = asked.get(id);
  if (hit && Date.now() - hit.at < HISTORY_TTL_MS) return hit.report;
  const report = fetch(`/api/history/${encodeURIComponent(id)}`).then((r) => r.json() as Promise<HistoryReport>);
  asked.set(id, { at: Date.now(), report });
  report.catch(() => asked.delete(id));
  return report;
}

/**
 * R12: the token's depth over time from the hourly snapshots, with the knocked-out venues (or,
 * with none knocked out, the largest) as land, and one line per venue below.
 */
export function History({ id, name, view, ko, topId }: { id: string; name: string; view: DepthView; ko: Set<string>; topId: string | null }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  useEffect(() => {
    let live = true;
    historyOnce(id)
      .then((report) => live && setLoad({ state: "done", report }))
      .catch(() => live && setLoad({ state: "failed" }));
    return () => {
      live = false;
    };
  }, [id]);

  let body;
  const drops = load.state === "done" && load.report.ok && load.report.times.length >= 2 ? depthDrops(load.report, view) : [];
  if (load.state === "loading") body = <p className="note">Reading the hourly snapshots…</p>;
  else if (load.state === "failed") body = <p className="note">Could not reach the server.</p>;
  else if (!load.report.ok) {
    body = <p className="note">Hourly snapshots are kept for the 50 watchlist tokens; {name} is not one of them.</p>;
  } else if (load.report.times.length < 2) {
    body = <p className="note">History starts with the next hourly snapshot.</p>;
  } else if (load.report.views[view].length === 0) {
    body = (
      <p className="note">
        No venue passed our checks in any snapshot, so there is no counted depth to chart. Quoted shows the figures as
        CoinGecko quotes them.
      </p>
    );
  } else {
    const r = load.report;
    // With nothing knocked out, the chart stays water and draws the top venue's absence as a line.
    const knocked = ko.size > 0;
    const removed = knocked ? ko : new Set(topId ? [topId] : []);
    body = (
      <>
        <DepthOverTime report={r} view={view} removed={removed} knocked={knocked} />
        {drops.length > 0 && <Drops drops={drops} view={view} />}
        <VenueLines report={r} view={view} removed={knocked ? ko : new Set()} />
        <p className="note">
          {r.snapshots} hours of data since {when(r.times[0])}
          {r.stepHours > 1 && `, each point the mean of ${r.stepHours} hours`}. Hourly, so the latest point can differ from
          the live figures above.
        </p>
      </>
    );
  }
  return (
    <details className="history">
      <summary>
        Depth over time
        {drops.length > 0 && (
          <span className="drop-sum">
            : {view} depth fell {pct(drops[0].fall, 0)} {span(drops[0].hours, drops[0].atLeast)} from {when(drops[0].at)}
          </span>
        )}
      </summary>
      {body}
    </details>
  );
}

/** "for an hour", "for 3 hours", or "and has not recovered". */
const span = (hours: number | null, atLeast = false) =>
  hours === null ? "and has not recovered" : `for ${atLeast ? "at least " : ""}${hours === 1 ? "an hour" : `${hours} hours`}`;

/** R12: the falls of total depth to under half the day before, largest first, each with the venue that lost most. */
function Drops({ drops, view }: { drops: DepthDrop[]; view: DepthView }) {
  return (
    <ul className="drops">
      {drops.map((d) => (
        <li key={d.at}>
          <Hazard /> {view === "counted" ? "Counted" : "Quoted"} depth fell <span className="d">{pct(d.fall, 0)}</span> {span(d.hours, d.atLeast)} from{" "}
          {when(d.at)}
          {d.venue && (
            <>
              :{" "}
              {d.venue.how === "missing"
                ? `${d.venue.name} was missing from CoinGecko's data`
                : d.venue.how === "rekeyed"
                  ? `${d.venue.name} was not matched to its pool address that hour, so its depth was ${view === "counted" ? "counted at the estimate" : "listed under another key"}`
                  : d.venue.how === "idle"
                    ? `${d.venue.name}'s book was more than a day of its trading, so it was not counted`
                    : `${d.venue.name} fell from ${usdShort(d.venue.fromUsd)} to ${usdShort(d.venue.toUsd)}`}
            </>
          )}
          .
        </li>
      ))}
    </ul>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

function totals(series: HistorySeries[], steps: number, removed: Set<string>) {
  const all: (number | null)[] = [];
  const left: (number | null)[] = [];
  for (let i = 0; i < steps; i++) {
    let a = 0;
    let out = 0;
    let read = false;
    for (const s of series) {
      const d = s.depth[i];
      if (d === null) continue;
      read = true;
      a += d;
      if (removed.has(s.id)) out += d;
    }
    all.push(read ? a : null);
    left.push(read ? a - out : null);
  }
  return { all, left };
}

/** Index of the lowest total read, the latest among equals; null when nothing was read. */
function thinnestAt(all: (number | null)[]) {
  let at: number | null = null;
  all.forEach((x, i) => {
    if (x !== null && (at === null || x <= all[at]!)) at = i;
  });
  return at;
}

/** R12: the lowest total depth in the view over the window, against the latest hour read. */
function Thinnest({ all, times, stepHours }: { all: (number | null)[]; times: string[]; stepHours: number }) {
  const at = thinnestAt(all);
  const now = all[lastRead(all)];
  if (at === null || now == null) return null;
  const unit = stepHours > 1 ? `${stepHours}-hour stretch` : "hour";
  if (at === lastRead(all)) return <p className="thinnest">The latest {unit} is the thinnest so far.</p>;
  return (
    <p className="thinnest">
      Thinnest {unit}: <span className="d">{usd(all[at]!)}</span> at {when(times[at])},{" "}
      {now > 0 ? `${pct(1 - all[at]! / now, 0)} below now` : "with nothing now"}.
    </p>
  );
}

/** Rounds up to 1, 2, 2.5 or 5 × a power of ten, for axis ticks. */
function niceStep(max: number, ticks: number) {
  const raw = max / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
}

/** Runs of consecutive non-null steps, so a missed snapshot breaks the line instead of bridging it. */
function runs(xs: (number | null)[]) {
  const out: number[][] = [];
  let cur: number[] = [];
  xs.forEach((x, i) => {
    if (x === null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(i);
  });
  if (cur.length) out.push(cur);
  return out;
}

function DepthOverTime({
  report,
  view,
  removed,
  knocked,
}: {
  report: HistoryReport & { ok: true };
  view: DepthView;
  removed: Set<string>;
  knocked: boolean;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const series = report.views[view];
  const n = report.times.length;
  const { all, left } = totals(series, n, removed);
  const removedNames = [...removed].map((id) => series.find((s) => s.id === id)?.name ?? id);
  const landLabel = removedNames.length === 1 ? removedNames[0] : `${removedNames.length} knocked-out venues`;

  const H = width < 560 ? 170 : 220;
  const m = { l: 52, r: 12, t: 22, b: 24 };
  const w = Math.max(0, width - m.l - m.r);
  const h = H - m.t - m.b;
  const max = Math.max(1, ...all.map((x) => x ?? 0));
  const step = niceStep(max, 3);
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => m.l + (i / (n - 1)) * w;
  const y = (v: number) => m.t + h - (v / top) * h;
  const t0 = Date.parse(report.times[0]);
  const stepMs = report.stepHours * HOUR;
  const xAt = (iso: string) => m.l + ((Date.parse(iso) - t0) / stepMs / (n - 1)) * w;

  const area = (upper: (number | null)[], lower: (number | null)[] | null) =>
    runs(upper)
      .map((idx) => {
        const up = idx.map((i) => `${x(i)},${y(upper[i]!)}`);
        const down = idx
          .slice()
          .reverse()
          .map((i) => `${x(i)},${y(lower ? lower[i]! : 0)}`);
        return `M${up.join("L")}L${down.join("L")}Z`;
      })
      .join("");
  const line = (xs: (number | null)[]) =>
    runs(xs)
      .map((idx) => `M${idx.map((i) => `${x(i)},${y(xs[i]!)}`).join("L")}`)
      .join("");

  // Day ticks at 00:00 UTC, or every 6 hours when the window is under two days.
  const span = (n - 1) * stepMs;
  const tickMs = span < 2 * 24 * HOUR ? 6 * HOUR : 24 * HOUR;
  const xticks: { at: number; label: string }[] = [];
  for (let t = Math.ceil(t0 / tickMs) * tickMs; t <= t0 + span; t += tickMs) {
    const d = new Date(t);
    const label =
      tickMs === 24 * HOUR
        ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
        : `${String(d.getUTCHours()).padStart(2, "0")}:00`;
    xticks.push({ at: m.l + ((t - t0) / span) * w, label });
  }
  const events = report.events.filter((e) => e.kind === "gone");

  const shown = hover ?? lastRead(all);
  const thin = thinnestAt(all) === lastRead(all) ? null : thinnestAt(all);
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <figure className="over-time">
      <figcaption className="depth-head">
        <span aria-live="polite">
          <b>{when(report.times[shown])}</b>{" "}
          {all[shown] === null ? (
            "no snapshot"
          ) : all[shown] === 0 ? (
            "no venue passed our checks"
          ) : (
            <>
              {view === "counted" ? "Counted" : "Quoted"} <span className="d">{usd(all[shown]!)}</span>, without {landLabel}{" "}
              <span className="d">{usd(left[shown]!)}</span>
            </>
          )}
        </span>
        <span className="legend" aria-hidden="true">
          <span>
            <i className="sw exchange" />
            {knocked ? "Depth left" : "Depth"}
          </span>
          {knocked ? (
            <span>
              <i className="sw land" />
              {landLabel}
            </span>
          ) : (
            <span>
              <i className="sw dash" />
              Without {landLabel}
            </span>
          )}
        </span>
      </figcaption>
      <div ref={ref} className="plot">
        {width > 0 && (
          <svg
            width={width}
            height={H}
            role="img"
            aria-label={`${view} sell depth within 2% over ${report.snapshots} hourly snapshots, from ${usd(all[0] ?? 0)} to ${usd(all[lastRead(all)] ?? 0)}; without ${landLabel}, from ${usd(left[0] ?? 0)} to ${usd(left[lastRead(all)] ?? 0)}. ${events.length} venue(s) gone.`}
          >
            {Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step).map((v) => (
              <g key={v} className="grid">
                <line x1={m.l} x2={m.l + w} y1={y(v)} y2={y(v)} />
                <text x={m.l - 8} y={y(v)} dy="0.32em" textAnchor="end">
                  {v === 0 ? "$0" : usdShort(v)}
                </text>
              </g>
            ))}
            {xticks.map((t) => (
              <text key={t.at} className="xtick" x={t.at} y={H - 6} textAnchor="middle">
                {t.label}
              </text>
            ))}
            {knocked ? (
              <>
                <path className="water" d={area(left, null)} />
                <path className="land" d={area(all, left)} />
                <path className="shore" d={line(left)} />
              </>
            ) : (
              <>
                <path className="water" d={area(all, null)} />
                <path className="without" d={line(left)} />
              </>
            )}
            <path className="total" d={line(all)} />
            {thin !== null && (
              <g className="thin-mark">
                <circle cx={x(thin)} cy={y(all[thin]!)} r={4} />
                <text x={x(thin)} y={y(all[thin]!) - 9} textAnchor={x(thin) > m.l + w - 60 ? "end" : x(thin) < m.l + 60 ? "start" : "middle"}>
                  thinnest
                </text>
              </g>
            )}
            {events.map((e) => (
              <EventMark key={`${e.venueId}-${e.at}`} e={e} x={xAt(e.at)} top={m.t} bottom={m.t + h} right={m.l + w} />
            ))}
            {hover !== null && <line className="cross" x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + h} />}
            <rect
              className="hit"
              x={m.l}
              y={m.t}
              width={w}
              height={h}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}
      </div>
      <Thinnest all={all} times={report.times} stepHours={report.stepHours} />
    </figure>
  );
}

function EventMark({ e, x, top, bottom, right }: { e: VenueEvent; x: number; top: number; bottom: number; right: number }) {
  const label = `${e.name} gone`;
  const nearEnd = x > right - label.length * 7;
  return (
    <g className="event">
      <title>{`${e.name} gone ${when(e.at)}: ${usd(e.depthUsd)}, ${(e.share * 100).toFixed(0)}% of quoted depth the hour before`}</title>
      <line x1={x} x2={x} y1={top} y2={bottom} />
      <foreignObject x={x - 8} y={top - 18} width={16} height={16}>
        <Hazard />
      </foreignObject>
      <text x={nearEnd ? x - 12 : x + 12} y={top - 6} textAnchor={nearEnd ? "end" : "start"}>
        {label}
      </text>
    </g>
  );
}

function lastRead(xs: (number | null)[]) {
  for (let i = xs.length - 1; i >= 0; i--) if (xs[i] !== null) return i;
  return xs.length - 1;
}

/** One line per venue, each on its own scale: the largest now, plus any that went. */
function VenueLines({ report, view, removed }: { report: HistoryReport & { ok: true }; view: DepthView; removed: Set<string> }) {
  const series = report.views[view];
  const gone = new Map(report.events.filter((e) => e.kind === "gone").map((e) => [e.venueId, e]));
  const pick = [...series.slice(0, PER_VENUE), ...series.slice(PER_VENUE).filter((s) => gone.has(s.id))];
  const n = report.times.length;
  return (
    <ol className="venue-lines" aria-label="Depth by venue">
      {pick.map((s) => {
        const peak = Math.max(1, ...s.depth.map((d) => d ?? 0));
        const now = s.depth[lastRead(s.depth)];
        const pts = runs(s.depth)
          .map((idx) => `M${idx.map((i) => `${(i / (n - 1)) * 100},${30 - ((s.depth[i] ?? 0) / peak) * 28}`).join("L")}`)
          .join("");
        const g = gone.get(s.id);
        const out = removed.has(s.id);
        return (
          <li key={s.id} className={out ? "out" : undefined}>
            <span className="vl-name">
              <i className={`sw ${out ? "land" : s.type}`} aria-hidden="true" /> {s.name}
            </span>
            <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
              <path d={pts} vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="vl-now">
              now <span className="d">{now === null ? "–" : usdShort(now)}</span>
            </span>
            <span className="vl-peak">
              peak <span className="d">{usdShort(peak)}</span>
            </span>
            {g && (
              <span className="vl-gone">
                <Hazard /> gone {when(g.at)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
