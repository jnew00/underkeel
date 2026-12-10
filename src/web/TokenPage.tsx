import { useEffect, useState, type ReactNode } from "react";
import { COIN_ID, type PoolCheckView, type TokenReport } from "../lib/api.ts";
import { pct, usd, utc } from "../lib/format.ts";
import { headline, type Headline } from "../lib/method/headline.ts";
import { disagrees } from "../lib/method/crosscheck.ts";
import { knockOut, presetIds, type Preset } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { SOLANA_ADDRESS } from "../lib/search.ts";
import { totalDepth, venuesInView, type DepthView, type Venue } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { DepthStrip } from "./DepthStrip.tsx";
import { History, historyOnce } from "./History.tsx";
import { Hazard } from "./Hazard.tsx";
import { ExplainerSteps } from "./Explainer.tsx";
import { HeadlineAnswer } from "./Headline.tsx";
import { ExitPlan } from "./ExitPlan.tsx";
import { Link, navigate, SITE_TITLE } from "./router.tsx";

type Load = { state: "loading" } | { state: "done"; report: TokenReport } | { state: "failed" };

export function TokenPage({ id, search }: { id: string; search: URLSearchParams }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  // The sale while the slider is being dragged; the URL takes it on release.
  const [draft, setDraft] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  // A coin ID, or a Solana mint: a token with no CoinGecko coin page is read from its pools.
  const valid = COIN_ID.test(id) || SOLANA_ADDRESS.test(id);
  useEffect(() => {
    if (!valid) return;
    const ctrl = new AbortController();
    // The history section opens with the token: ask for both at once (a mint has none until it moves to its coin ID).
    if (COIN_ID.test(id)) void historyOnce(id).catch(() => {});
    fetch(`/api/token/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TokenReport>)
      .then((report) => {
        // A listed coin opened by its mint moves to its coin ID, where history and the share card live.
        if (report.ok && report.map.coinId !== id) navigate(`/token/${encodeURIComponent(report.map.coinId)}${location.search}`, { replace: true });
        else setLoad({ state: "done", report });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [id, valid, attempt]);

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
  if (!valid) return state(<>Not a CoinGecko coin ID or a Solana mint: {id}</>);
  if (load.state === "loading") return state("Loading venue data…");
  if (load.state === "failed") return state(<>Could not reach the server. {retry}</>);
  const res = load.report;
  if (!res.ok) {
    if (res.status === 404) {
      return state(
        SOLANA_ADDRESS.test(id) ? (
          <>CoinGecko has no coin page for {id}, and no Solana pool of it against SOL, USDC or USDT.</>
        ) : (
          <>No CoinGecko coin with ID “{id}”.</>
        ),
      );
    }
    if (res.status === 429) return state(<>Too many lookups in the last minute. Wait a minute, then {retry}</>);
    if (res.budget) return state(<>Underkeel has used its CoinGecko call allowance for now. Try again within the hour.</>);
    return state(
      <>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </>,
    );
  }

  const view: DepthView = search.get("view") === "quoted" ? "quoted" : "counted";
  const asked = (search.get("ko") ?? "").split(",").filter(Boolean);
  const sellParam = Math.round(Number(search.get("sell")));
  const sell = Number.isFinite(sellParam) && sellParam > 0 ? sellParam : null;
  // Set by the wallet's links: the holding the reader came from, marked on the sale slider.
  const heldParam = Math.round(Number(search.get("held")));
  const held = Number.isFinite(heldParam) && heldParam > 0 ? heldParam : null;

  const map = res.map;
  const symbol = res.symbol?.toUpperCase() ?? null;
  // The answer is always on counted depth; the toggle switches the chart, table and knock-out.
  const h = headline(map, "counted");
  const venues = venuesInView(map, view);
  const counted = new Map(venuesInView(map, "counted").map((v) => [v.id, v]));
  const inView = new Set(venues.map((v) => v.id));
  // IDs not in this view (a link from an older leaderboard run, or from before a pool was re-keyed) knock out nothing, so drop them here.
  const ko = new Set(asked.filter((x) => inView.has(x)));
  const result = knockOut(venues, ko);
  const knocked = result.removedIds.length > 0;
  const volumeTotal = map.venues.reduce((a, v) => a + v.volumeUsd, 0);
  const depthIn = (v: Venue) => (view === "counted" ? counted.get(v.id)?.sellDepthUsd : v.sellDepthUsd) ?? 0;
  // Share bars are scaled to the deepest venue, so the column compares venues; the % beside it is the share.
  const maxDepth = Math.max(...venues.map((v) => v.sellDepthUsd), 1);
  const byDepth = (a: Venue, b: Venue) => depthIn(b) - depthIn(a) || b.sellDepthUsd - a.sellDepthUsd;
  // Venues at 0.5% of the view or more, and any knocked out, show; the rest and the idle exchanges fold.
  const shown = map.venues.filter((v) => inView.has(v.id) && (ko.has(v.id) || depthIn(v) >= SMALL * result.totalUsd)).sort(byDepth);
  const small = map.venues.filter((v) => inView.has(v.id) && !shown.includes(v)).sort(byDepth);
  const idle = map.venues.filter((v) => !inView.has(v.id)).sort(byDepth);
  // Latest attempt per pool; res.checks is newest first.
  const checks = new Map<string, PoolCheckView>();
  for (const c of res.checks ?? []) if (!checks.has(c.pool)) checks.set(c.pool, c);

  const href = (next: { view?: DepthView; ko?: string[]; sell?: number | null }) => {
    const q = new URLSearchParams();
    const v = next.view ?? view;
    if (v !== "counted") q.set("view", v);
    const k = next.ko ?? [...ko];
    if (k.length) q.set("ko", k.join(","));
    const n = next.sell === undefined ? sell : next.sell;
    if (n) q.set("sell", String(n));
    if (held) q.set("held", String(held));
    const s = q.toString();
    return `/token/${id}${s ? `?${s}` : ""}`;
  };
  const toggle = (vid: string) => href({ ko: ko.has(vid) ? [...ko].filter((x) => x !== vid) : [...ko, vid] });
  // Switching view keeps the knock-outs that exist in the other view.
  const switchTo = (v: DepthView) => {
    const there = new Set(venuesInView(map, v).map((x) => x.id));
    return href({ view: v, ko: [...ko].filter((x) => there.has(x)) });
  };
  const presetOn = (p: Preset) => {
    const ids = presetIds(venues, p);
    return ids.length > 0 && ids.length === ko.size && ids.every((x) => ko.has(x));
  };
  const presetLabel = (p: Preset, label: string) => (p === "largest" && venues[0] ? `${label}: ${venues[0].name}` : label);
  // Tokens with no coin page are small: the exit plan opens on a sale a holder of one might make.
  const defaultSale = map.unlisted ? 1_000 : 100_000;
  const audit = h.quotedUsd > 0 ? <Audit h={h} unlisted={!!map.unlisted} /> : <p>No market quotes a depth figure.</p>;
  const row = (v: Venue) => (
    <VenueRow key={v.id} v={v} c={counted.get(v.id)} shown={inView.has(v.id)} out={ko.has(v.id)} depth={depthIn(v)} total={result.totalUsd} maxDepth={maxDepth} volumeTotal={volumeTotal} check={checks.get(v.id)} toggle={toggle(v.id)} view={view} />
  );

  return (
    <div className="chart">
      <section className="sheet">
        <div className="title-row">
          <h1 className="cartouche">
            {map.name} {symbol && <small>{symbol}</small>}
          </h1>
          <span className="share">
            <Share id={id} view={view} ko={ko} card={!map.unlisted} />
          </span>
        </div>

        <DocTitle text={`${map.name}${symbol ? ` (${symbol})` : ""}: how much can be sold · Underkeel`} />
        <div className="cockpit-wrap">
          <div className={`cockpit${venues.length === 0 ? " one" : ""}${held ? " sale-first" : ""}`}>
            <HeadlineAnswer
              name={map.name}
              h={h}
              knocked={knocked}
              unlisted={map.unlisted}
              marketCapUsd={map.unlisted ? null : map.marketCapUsd}
              poolsFailed={res.poolsFailed !== undefined}
            />
            {venues.length > 0 && (
              <ExitPlan
                name={map.name}
                mint={res.mint ?? null}
                size={draft ?? sell ?? defaultSale}
                settled={sell ?? defaultSale}
                held={held}
                venues={venues}
                ko={ko}
                view={view}
                onDraft={setDraft}
                onSell={(n) => {
                  setDraft(null);
                  navigate(href({ sell: n === defaultSale ? null : n }), { replace: true });
                }}
              />
            )}
          </div>
        </div>

        <div className="controls">
          <span className="toggle" role="group" aria-label="Depth shown">
            <Link to={switchTo("counted")} aria-current={view === "counted" ? "true" : undefined}>
              Counted
            </Link>
            <Link to={switchTo("quoted")} aria-current={view === "quoted" ? "true" : undefined}>
              Quoted
            </Link>
          </span>
          <span className="sep" aria-hidden="true" />
          <span className="k">Knock out:</span>
          {PRESETS.map(([p, label]) => (
            <Link key={p} className={`btn${p === "largest" ? " primary-preset" : ""}`} to={href({ ko: presetIds(venues, p) })} aria-current={presetOn(p) ? "true" : undefined}>
              {presetOn(p) && <Hazard />}
              {presetLabel(p, label)}
            </Link>
          ))}
          {ko.size === 0 ? (
            <span className="reset" aria-disabled="true">
              Reset
            </span>
          ) : (
            <Link className="reset" to={href({ ko: [] })}>
              Reset
            </Link>
          )}
        </div>

        {venues.length === 0 ? (
          <p className="state whatif">
            {view === "counted"
              ? "No venue passes our checks, so there is no counted depth. Switch to Quoted to see CoinGecko's figures."
              : "No market quotes a sell depth within 2% of the price. See the markets left out below."}
          </p>
        ) : (
          <DepthStrip venues={venues} ko={ko} result={result} view={view} toggle={toggle} help={<ExplainerSteps name={map.name} h={h} />} />
        )}

        {/* Below 1040px the panel drops to the foot of the page; the ladder shows here instead. */}
        <section className="audit-inline" aria-label="Quoted to counted depth">
          <h2>Sell depth within 2%</h2>
          {audit}
        </section>

        <details className="venues-section">
          <summary>
            Venues: {map.venues.length}, one by one
          </summary>
          {h.pools.quotedShare !== null && h.pools.volumeShare !== null && h.pools.quotedShare > 0 && (
            <p className="venues-cap">
              Solana pools: <span className="d">{pct(h.pools.quotedShare, h.pools.quotedShare < 0.1 ? 1 : 0)}</span> of quoted
              depth, <strong>{pct(h.pools.volumeShare, 0)}</strong> of 24h trading.
            </p>
          )}
          <div className="table-wrap">
            <table className="venues stack venue-table" aria-label={`Venues of ${map.name}`}>
              <thead>
                <tr>
                  <th>
                    <span className="sr">Knock out</span>
                  </th>
                  <th>Venue</th>
                  <th>Checked</th>
                  <th className="num">Quoted</th>
                  <th className="num">Counted</th>
                  <th className="num">Share</th>
                  <th>
                    <span className="sr">Share bar</span>
                  </th>
                  <th className="num">24h trading</th>
                  <th className="num">Spread</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(row)}
                {small.length > 0 && (
                  <Fold
                    label={`${small.length} ${small.length === 1 ? "venue" : "venues"} under ${SMALL * 100}%`}
                    figure={`${usd(totalDepth(small.map((v) => ({ ...v, sellDepthUsd: depthIn(v) }))))} ${view}`}
                  >
                    {small.map(row)}
                  </Fold>
                )}
                {idle.length > 0 && (
                  <Fold
                    label={`${idle.length} idle ${idle.length === 1 ? "exchange" : "exchanges"}`}
                    figure={`${usd(totalDepth(idle))} quoted, not counted`}
                  >
                    {idle.map(row)}
                  </Fold>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td></td>
                  <td colSpan={2} className="lead-cell">
                    Total ({map.venues.length} {map.venues.length === 1 ? "venue" : "venues"})
                  </td>
                  <td className="num c-quoted" data-label="Quoted">
                    {usd(h.quotedUsd)}
                  </td>
                  <td className="num dep c-dep" data-label="Counted">
                    {usd(h.parts.countedUsd)}
                  </td>
                  <td colSpan={4}></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="note chip-key">
            {(Object.keys(LABEL_HELP) as (keyof typeof LABEL_HELP)[])
              .filter((l) => map.venues.some((v) => checkedLabel(v, counted.get(v.id)) === l))
              .map((l) => (
                <span key={l}>
                  <span className={`chip ${l}`}>{l}</span> {LABEL_HELP[l]}{" "}
                </span>
              ))}
            <Link to={`/help?token=${id}`}>How counted depth is worked out</Link>
          </p>
        </details>

        {!map.unlisted && <History id={id} name={map.name} view={view} ko={ko} topId={h.top?.id ?? null} />}

        {checks.size > 0 && <CrossCheck checks={[...checks.values()]} venues={map.venues} />}

        {map.excluded.length > 0 && (
          <details>
            <summary>Markets left out: {map.excluded.length} (stale, anomalous, on another chain, or with no depth figure)</summary>
            <div className="table-wrap">
              <table className="venues stack" aria-label={`Markets of ${map.name} left out`}>
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Pair</th>
                    <th>Reason</th>
                    <th className="num">Sell depth</th>
                    <th className="num">24h volume</th>
                  </tr>
                </thead>
                <tbody>
                  {map.excluded.map((e, i) => (
                    <tr key={i}>
                      <td className="lead-cell">{e.venueName}</td>
                      <td data-label="Pair">{e.pair}</td>
                      <td className="wide-cell" data-label="Reason">
                        {e.reasons.map((r) => REASON[r]).join(", ")}
                      </td>
                      <td className="num dep" data-label="Sell depth">
                        {e.sellDepthUsd !== null ? usd(e.sellDepthUsd) : "–"}
                      </td>
                      <td className="num" data-label="24h volume">
                        {usd(e.volumeUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      <aside className="panel" aria-label="Totals and data">
        <section className="audit-panel">
          <h2>Sell depth within 2%</h2>
          {audit}
        </section>
        <dl className="facts">
          {h.dependence && (
            <>
              <dt>Dependence</dt>
              <dd>
                {h.dependence.score.toFixed(1)} of 100, {h.dependence.label}: the top venue&apos;s share
              </dd>
            </>
          )}
          {!map.unlisted && (
            <>
              <dt>Market cap</dt>
              <dd>
                {map.marketCapUsd !== null ? usd(map.marketCapUsd) : "not reported"}
              </dd>
              <dt>Read by CoinGecko</dt>
              <dd>{map.dataAsOf ? utc(map.dataAsOf) : "unknown"}</dd>
            </>
          )}
          <dt>Fetched</dt>
          <dd>{utc(res.fetchedAt)}</dd>
          <dt>{map.unlisted ? "Pools" : "Markets"}</dt>
          <dd>
            {map.unlisted
              ? `${map.venues.length}${map.unlisted.poolsSkipped > 0 ? `, and ${map.unlisted.poolsSkipped} left out (no reserve, or not against SOL, USDC or USDT)` : ""}`
              : map.tickerCount}
            {res.hitPageCap && (
              <>
                {" "}
                <span className="flag hazard">page cap reached, totals may be incomplete</span>
              </>
            )}
          </dd>
        </dl>
        <p>
          <Link to={`/help?token=${id}`}>Help: how each figure is worked out</Link>
        </p>
        <Attribution />
      </aside>
    </div>
  );
}

/** Venues under this share of the view fold into one row. */
const SMALL = 0.005;

function VenueRow({
  v,
  c,
  shown,
  out,
  depth,
  total,
  maxDepth,
  volumeTotal,
  check,
  toggle,
  view,
}: {
  v: Venue;
  c?: Venue;
  shown: boolean;
  out: boolean;
  depth: number;
  total: number;
  maxDepth: number;
  volumeTotal: number;
  check?: PoolCheckView;
  toggle: string;
  view: DepthView;
}) {
  return (
    <tr className={out ? "out" : shown ? undefined : "idle"}>
      <td className="act-cell">
        {shown && (
          <Link className="act" to={toggle} aria-label={`${out ? "Restore" : "Knock out"} ${v.name}`}>
            {out ? "Restore" : "Knock out"}
          </Link>
        )}
      </td>
      <td className="lead-cell">
        {out && <Hazard label="Knocked out" />}
        <span className="x">
          <VenueName v={v} />
        </span>
      </td>
      <td className="c-type">
        <Checked v={v} c={c} check={check} />
      </td>
      <td className="num c-quoted" data-label="Quoted">
        {usd(v.sellDepthUsd)}
      </td>
      <td className="num dep c-dep" data-label="Counted">
        {c ? <span className="x">{usd(c.sellDepthUsd)}</span> : <span className="none">not counted</span>}
      </td>
      <td className="num c-share" data-label={`Share of ${view}`}>
        {shown ? <span className="d">{pct(depth / total)}</span> : "–"}
      </td>
      <td className="bar" aria-hidden="true">
        {shown && <span className={`share-bar ${v.type}`} style={{ width: `${(depth / maxDepth) * 100}%` }} />}
      </td>
      <td className="num c-vol" data-label="24h trading">
        {volumeTotal > 0 ? pct(v.volumeUsd / volumeTotal) : "–"}
      </td>
      <td className="num c-spread" data-label="Spread">
        {v.spreadPct !== null ? `${v.spreadPct.toFixed(2)}%` : "–"}
      </td>
    </tr>
  );
}

/** A folded group of venue rows behind one summary row, so the table's total still adds up. */
function Fold({ label, figure, children }: { label: string; figure: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className="fold">
        <td colSpan={9}>
          <button type="button" className="linkish" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide" : "Show"} {label}
          </button>{" "}
          <span className="fold-fig">{figure}</span>
        </td>
      </tr>
      {open && children}
    </>
  );
}

const PRESETS: [Preset, string][] = [
  ["largest", "Largest venue"],
  ["exchanges", "All exchanges"],
  ["solana_pools", "All Solana pools"],
];

/** Quoted depth less idle exchanges and the pool recheck leaves counted depth, then what counted depth is made of. */
function Audit({ h, unlisted }: { h: Headline; unlisted: boolean }) {
  const p = h.parts;
  return (
    <dl className="totals audit">
      <div className="quoted">
        <dt>{unlisted ? "2% of pool reserves" : "Quoted by CoinGecko"}</dt>
        <dd className="d">{usd(h.quotedUsd)}</dd>
      </div>
      {p.idleCount > 0 && (
        <div className="step">
          <dt>Idle exchanges ({p.idleCount})</dt>
          <dd className="d">−{usd(p.idleUsd)}</dd>
        </div>
      )}
      {Math.round(p.poolCutUsd) !== 0 && (
        <div className="step">
          <dt>Solana pools, rechecked</dt>
          <dd className="d">
            {p.poolCutUsd > 0 ? "−" : "+"}
            {usd(Math.abs(p.poolCutUsd))}
          </dd>
        </div>
      )}
      <div className="on">
        <dt>Counted</dt>
        <dd className="d">{usd(p.countedUsd)}</dd>
      </div>
      {p.measuredUsd > 0 && (
        <div className="part">
          <dt>Solana pools, measured through Jupiter</dt>
          <dd className="d">{usd(p.measuredUsd)}</dd>
        </div>
      )}
      {p.estimatedUsd > 0 && (
        <div className="part">
          <dt>Solana pools, estimated</dt>
          <dd className="d">{usd(p.estimatedUsd)}</dd>
        </div>
      )}
      {!unlisted && (
        <div className="part">
          <dt>Active exchanges ({p.activeCount})</dt>
          <dd className="d">{usd(p.activeUsd)}</dd>
        </div>
      )}
    </dl>
  );
}

const REASON = { stale: "stale", anomaly: "anomaly", other_chain: "other chain", no_depth: "no depth figure" } as const;

// Pools link to GeckoTerminal, CoinGecko's onchain site, by address.
function VenueName({ v }: { v: Venue }) {
  if (!v.pool) return <>{v.name}</>;
  return (
    <a href={`https://www.geckoterminal.com/solana/pools/${v.pool.address}`} target="_blank" rel="noreferrer">
      {v.name}
    </a>
  );
}

/** What we checked for a venue: its kind, how its counted depth was found, and anything to note. */
function Checked({ v, c, check }: { v: Venue; c?: Venue; check?: PoolCheckView }) {
  const notes: { text: string; hazard?: boolean }[] = [];
  if (v.type === "solana_pool" && !v.pool) notes.push({ text: "pool not identified" });
  if (v.pairs.length > 1) notes.push({ text: `${v.pairs.length} pairs` });
  if (c?.depthSource !== "measured" && check?.jupiterUsd != null && disagrees(v.sellDepthUsd, check.jupiterUsd)) {
    notes.push({ text: `Jupiter ${usd(check.jupiterUsd)}`, hazard: true });
  }
  const label = checkedLabel(v, c);
  return (
    <span className="checked">
      <span className="type" title={v.type === "exchange" ? "Exchange" : "Solana pool"}>
        <i className={`sw ${v.type}`} aria-hidden="true" />
        <span className="type-text">{v.type === "exchange" ? "Exchange" : "Solana pool"}</span>
      </span>{" "}
      <span className={`chip ${label}`} title={LABEL_HELP[label]}>
        {label}
      </span>
      {v.type === "exchange" && (
        <span className="days">
          {v.depthToVolume === null ? "no trading in 24h" : `${daysOf(v.depthToVolume)} of trading`}
        </span>
      )}
      {notes.map((n) => (
        <span key={n.text} className={`flag ${n.hazard ? "hazard" : "note-flag"}`}>
          {n.text}
        </span>
      ))}
    </span>
  );
}

/** How a venue's counted depth was found: the chip beside its kind. */
const checkedLabel = (v: Venue, c?: Venue) =>
  v.type === "solana_pool" ? (c?.depthSource === "measured" ? "measured" : "estimated") : v.idle ? "idle" : "active";

const daysOf = (r: number) => `${r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1)} ${r === 1 ? "day" : "days"}`;

const LABEL_HELP = {
  measured: "We asked Jupiter for a sale quote through this pool and used it.",
  estimated: "No Jupiter quote yet, so depth is worked out from the funds in the pool.",
  active: "The exchange trades at least its quoted depth in a day, so we count it.",
  idle: "Its quoted orders are more than a day of its own trading, so we leave them out.",
} as const;

const CHECK_STATUS = {
  other_route: "Jupiter routed the sale through another pool",
  no_route: "no Jupiter route through this pool",
  unconverged: "no quote within 5% of the target in 7 tries",
  no_label: "DEX not quoted by Jupiter",
  error: "check failed",
} as const;

/** R7: CoinGecko's pool depth beside the depth measured from Jupiter quotes through that pool alone. */
function CrossCheck({ checks, venues }: { checks: PoolCheckView[]; venues: Venue[] }) {
  const byId = new Map(venues.map((v) => [v.id, v]));
  return (
    <details>
      <summary>
        Pool depth checked against Jupiter: {checks.filter((c) => c.status === "ok").length} of {checks.length} pools
      </summary>
      <p className="note">Each pool quoted alone on Jupiter; rows more than 25% apart are marked.</p>
      <div className="table-wrap">
        <table className="venues checks stack" aria-label="Pool depth: CoinGecko against Jupiter">
          <thead>
            <tr>
              <th>Pool</th>
              <th className="num">CoinGecko</th>
              <th className="num">Jupiter</th>
              <th className="num">CoinGecko ÷ Jupiter</th>
              <th className="num">Estimate</th>
              <th>Checked</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.pool} className={c.jupiterUsd !== null && disagrees(c.reportedUsd, c.jupiterUsd) ? "flagged" : undefined}>
                <td className="lead-cell">
                  <a href={`https://www.geckoterminal.com/solana/pools/${c.pool}`} target="_blank" rel="noreferrer">
                    {byId.get(c.pool)?.name ?? `${c.pool.slice(0, 4)}…${c.pool.slice(-4)}`}
                  </a>
                </td>
                <td className="num dep" data-label="CoinGecko">
                  {usd(c.reportedUsd)}
                </td>
                {c.status === "ok" && c.jupiterUsd !== null ? (
                  <>
                    <td className="num dep" data-label="Jupiter">
                      {usd(c.jupiterUsd)}
                    </td>
                    <td className="num ratio" data-label="CoinGecko ÷ Jupiter">
                      {(c.reportedUsd / c.jupiterUsd).toFixed(2)}×
                    </td>
                  </>
                ) : (
                  <td colSpan={2} className="note wide-cell">
                    {CHECK_STATUS[c.status as keyof typeof CHECK_STATUS]}
                  </td>
                )}
                <td className="num dep" data-label="Estimate">
                  {reserveEstimate(byId.get(c.pool))}
                </td>
                <td data-label="Checked">{utc(c.checkedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">Quotes from Jupiter (jup.ag); pool data by CoinGecko.</p>
    </details>
  );
}

function reserveEstimate(v?: Venue) {
  const reserve = v?.pool?.reserveUsd;
  return reserve != null ? usd(CP_DEPTH_SHARE_OF_RESERVE * reserve) : "–";
}

/** R11: copy this page's link, which previews as the share card for this view and knock-out. */
function Share({ id, view, ko, card: hasCard }: { id: string; view: DepthView; ko: Set<string>; card: boolean }) {
  const [copied, setCopied] = useState(false);
  const q = new URLSearchParams();
  if (view === "quoted") q.set("view", view);
  if (ko.size) q.set("ko", [...ko].join(","));
  const card = `/api/card/${encodeURIComponent(id)}${q.size ? `?${q}` : ""}`;
  const copy = () =>
    navigator.clipboard.writeText(location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  return (
    <>
      <button type="button" className="btn" onClick={copy}>
        <span key={String(copied)} className="arrive">
          {copied ? "Link copied" : "Copy link"}
        </span>
      </button>
      {hasCard && (
        <a className="reset" href={card} target="_blank" rel="noreferrer">
          Share card
        </a>
      )}
    </>
  );
}

/** The tab title the Worker gives a token page's first load, kept through in-app navigation. */
function DocTitle({ text }: { text: string }) {
  useEffect(() => {
    document.title = text;
    return () => void (document.title = SITE_TITLE);
  }, [text]);
  return null;
}
