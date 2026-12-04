import { useEffect, useState, type ReactNode } from "react";
import { COIN_ID, type PoolCheckView, type TokenReport } from "../lib/api.ts";
import { pct, usd, usdShort, utc } from "../lib/format.ts";
import { headline, type Headline } from "../lib/method/headline.ts";
import { disagrees, TARGET_SHORTFALL } from "../lib/method/crosscheck.ts";
import { knockOut, presetIds, type Preset } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { venuesInView, type DepthView, type Venue } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { DepthStrip } from "./DepthStrip.tsx";
import { History } from "./History.tsx";
import { Hazard } from "./Hazard.tsx";
import { Explainer } from "./Explainer.tsx";
import { HeadlineAnswer } from "./Headline.tsx";
import { PositionCheck } from "./PositionCheck.tsx";
import { Link, navigate } from "./router.tsx";

type Load = { state: "loading" } | { state: "done"; report: TokenReport } | { state: "failed" };

export function TokenPage({ id, search }: { id: string; search: URLSearchParams }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!COIN_ID.test(id)) return;
    const ctrl = new AbortController();
    fetch(`/api/token/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TokenReport>)
      .then((report) => setLoad({ state: "done", report }))
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ state: "failed" });
      });
    return () => ctrl.abort();
  }, [id, attempt]);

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
  if (!COIN_ID.test(id)) return state(<>Not a CoinGecko coin ID: {id}</>);
  if (load.state === "loading") return state("Loading venue data…");
  if (load.state === "failed") return state(<>Could not reach the server. {retry}</>);
  const res = load.report;
  if (!res.ok) {
    if (res.status === 404) return state(<>No CoinGecko coin with ID “{id}”.</>);
    return state(
      <>
        CoinGecko returned an error ({res.status || "network"}). {retry}
      </>,
    );
  }

  const view: DepthView = search.get("view") === "quoted" ? "quoted" : "counted";
  const ko = new Set((search.get("ko") ?? "").split(",").filter(Boolean));
  const sellParam = Math.round(Number(search.get("sell")));
  const sell = Number.isFinite(sellParam) && sellParam > 0 ? sellParam : null;

  const map = res.map;
  // The answer is always on counted depth; the toggle switches the chart, table and knock-out.
  const h = headline(map, "counted");
  const venues = venuesInView(map, view);
  const counted = new Map(venuesInView(map, "counted").map((v) => [v.id, v]));
  const inView = new Set(venues.map((v) => v.id));
  const result = knockOut(venues, ko);
  const volumeTotal = map.venues.reduce((a, v) => a + v.volumeUsd, 0);
  const depthIn = (v: Venue) => (view === "counted" ? counted.get(v.id)?.sellDepthUsd : v.sellDepthUsd) ?? 0;
  // Venues in the view, deepest first, then the idle exchanges the counted view leaves out.
  const rows = [...map.venues].sort((a, b) => Number(!inView.has(a.id)) - Number(!inView.has(b.id)) || depthIn(b) - depthIn(a) || b.sellDepthUsd - a.sellDepthUsd);
  // Share bars are scaled to the deepest venue, so the column compares venues; the % beside it is the share.
  const maxDepth = Math.max(...venues.map((v) => v.sellDepthUsd), 1);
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
    const s = q.toString();
    return `/token/${id}${s ? `?${s}` : ""}`;
  };
  const toggle = (vid: string) => href({ ko: ko.has(vid) ? [...ko].filter((x) => x !== vid) : [...ko, vid] });
  const presetOn = (p: Preset) => {
    const ids = presetIds(venues, p);
    return ids.length > 0 && ids.length === ko.size && ids.every((x) => ko.has(x));
  };

  return (
    <div className="chart">
      <section className="sheet">
        <h1 className="cartouche">
          {map.name} <small>{id}</small>
        </h1>

        <DocTitle text={`${map.name}: how much can be sold · Last Venue Standing`} />
        <HeadlineAnswer name={map.name} h={h} />
        <Explainer name={map.name} h={h} />

        <div className="controls">
          <span className="toggle" role="group" aria-label="Depth shown">
            <Link to={href({ view: "counted", ko: [] })} aria-current={view === "counted" ? "true" : undefined}>
              Counted
            </Link>
            <Link to={href({ view: "quoted", ko: [] })} aria-current={view === "quoted" ? "true" : undefined}>
              As quoted
            </Link>
          </span>
          <span className="sep" aria-hidden="true" />
          <span className="k">Knock out:</span>
          {PRESETS.map(([p, label]) => (
            <Link key={p} className="btn" to={href({ ko: presetIds(venues, p) })} aria-current={presetOn(p) ? "true" : undefined}>
              {presetOn(p) && <Hazard />}
              {label}
            </Link>
          ))}
          <Link className="reset" to={href({ ko: [] })} aria-disabled={ko.size === 0 ? "true" : undefined}>
            Reset
          </Link>
          <span className="sep" aria-hidden="true" />
          <Share id={id} view={view} ko={ko} />
        </div>

        {venues.length === 0 ? (
          <p className="state whatif">
            {view === "counted"
              ? "No venue passes our checks, so there is no counted depth. Switch to As quoted to see CoinGecko's figures."
              : "No market reports a sell depth within 2% of the price. See the markets left out below."}
          </p>
        ) : (
          <>
            <DepthStrip venues={venues} ko={ko} result={result} view={view} />
            <PositionCheck
              venues={venues}
              result={result}
              ko={ko}
              view={view}
              sell={sell}
              onSell={(n) => navigate(href({ sell: n }), { replace: true })}
            />
          </>
        )}

        <div className="table-wrap">
          <table className="venues stack venue-table">
            <thead>
              <tr>
                <th>Venue</th>
                <th>What we checked</th>
                <th className="num">Quoted</th>
                <th className="num">Counted</th>
                <th className="num">Share of {view}</th>
                <th>
                  <span className="sr">Share bar</span>
                </th>
                <th className="num">Share of 24h trading</th>
                <th className="num">Spread</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const c = counted.get(v.id);
                const shown = inView.has(v.id);
                const out = ko.has(v.id);
                const depth = depthIn(v);
                return (
                  <tr key={v.id} className={out ? "out" : shown ? undefined : "idle"}>
                    <td className="lead-cell">
                      {out && <Hazard label="Knocked out" />}
                      <span className="x">
                        <VenueName v={v} />
                      </span>
                    </td>
                    <td className="c-type">
                      <Checked v={v} c={c} check={checks.get(v.id)} />
                    </td>
                    <td className="num c-quoted" data-label="Quoted">
                      {usd(v.sellDepthUsd)}
                    </td>
                    <td className="num dep c-dep" data-label="Counted">
                      {c ? <span className="x">{usd(c.sellDepthUsd)}</span> : <span className="none">not counted</span>}
                    </td>
                    <td className="num c-share" data-label={`Share of ${view}`}>
                      {shown ? pct(depth / result.totalUsd) : "–"}
                    </td>
                    <td className="bar" aria-hidden="true">
                      {shown && <span className={`share-bar ${v.type}`} style={{ width: `${(depth / maxDepth) * 100}%` }} />}
                    </td>
                    <td className="num c-vol" data-label="Share of 24h trading">
                      {volumeTotal > 0 ? pct(v.volumeUsd / volumeTotal) : "–"}
                    </td>
                    <td className="num c-spread" data-label="Spread">
                      {v.spreadPct !== null ? `${v.spreadPct.toFixed(2)}%` : "–"}
                    </td>
                    <td className="num end">
                      {shown && (
                        <Link className="act" to={toggle(v.id)} aria-label={`${out ? "Restore" : "Knock out"} ${v.name}`}>
                          {out ? "Restore" : "Knock out"}
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="lead-cell">
                  Total ({map.venues.length} {map.venues.length === 1 ? "venue" : "venues"})
                </td>
                <td className="num c-quoted" data-label="Quoted">
                  {usd(h.quotedUsd)}
                </td>
                <td className="num dep c-dep" data-label="Counted">
                  {usd(h.parts.countedUsd)}
                </td>
                <td colSpan={5}></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="note method-note">
          Counted depth takes a Solana pool at the depth we measured through Jupiter in the last 48 hours, or else at{" "}
          {(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of the funds in the pool, the depth of a constant-product pool;
          CoinGecko lists 2% for every pool, about 4× that. It takes an exchange at the depth CoinGecko lists when the
          exchange trades at least that much in a day, and leaves out idle exchanges. <Link to={`/method?token=${id}`}>Help and method</Link>
        </p>

        <History id={id} name={map.name} view={view} ko={ko} topId={h.top?.id ?? null} />

        {checks.size > 0 && <CrossCheck checks={[...checks.values()]} venues={map.venues} />}

        {map.excluded.length > 0 && (
          <details>
            <summary>Markets left out: {map.excluded.length} (stale, anomalous, on another chain, or with no depth figure)</summary>
            <div className="table-wrap">
              <table className="venues">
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
                      <td>{e.venueName}</td>
                      <td>{e.pair}</td>
                      <td>{e.reasons.map((r) => REASON[r]).join(", ")}</td>
                      <td className="num dep">{e.sellDepthUsd !== null ? usd(e.sellDepthUsd) : "–"}</td>
                      <td className="num">{usd(e.volumeUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      <aside className="panel" aria-label="Totals and data">
        <section>
          <h2>Sell depth within 2%</h2>
          {h.quotedUsd > 0 ? <Audit h={h} marketCapUsd={map.marketCapUsd} /> : <p>No market reports a depth figure.</p>}
        </section>
        <dl className="facts">
          <dt>Market cap</dt>
          <dd>{map.marketCapUsd !== null ? usd(map.marketCapUsd) : "not reported"}</dd>
          <dt>Read by CoinGecko</dt>
          <dd>{map.dataAsOf ? utc(map.dataAsOf) : "unknown"}</dd>
          <dt>Fetched</dt>
          <dd>{utc(res.fetchedAt)}</dd>
          <dt>Markets</dt>
          <dd>
            {map.tickerCount}
            {res.hitPageCap && (
              <>
                {" "}
                <span className="flag hazard">page cap reached, totals may be incomplete</span>
              </>
            )}
          </dd>
        </dl>
        <p>
          <Link to={`/method?token=${id}`}>Help: how each figure is worked out</Link>
        </p>
        <Attribution />
      </aside>
    </div>
  );
}

const PRESETS: [Preset, string][] = [
  ["largest", "Largest venue"],
  ["exchanges", "All exchanges"],
  ["solana_pools", "All Solana pools"],
];

/** Quoted depth less idle exchanges and the pool recheck, which leaves counted depth; then what counted depth is made of. */
function Audit({ h, marketCapUsd }: { h: Headline; marketCapUsd: number | null }) {
  const p = h.parts;
  const fig = (n: number) => <span className="d">{usd(n)}</span>;
  return (
    <>
      <dl className="totals audit">
        <div>
          <dt>Listed by CoinGecko</dt>
          <dd className="d">{usd(h.quotedUsd)}</dd>
        </div>
        {p.idleCount > 0 && (
          <div className="step">
            <dt>
              Idle exchanges ({p.idleCount})
            </dt>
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
      </dl>
      <p>
        Counted: {p.poolsUsd > 0 ? <>Solana pools {fig(p.poolsUsd)}</> : "no Solana pool depth"}
        {p.measuredUsd > 0 && p.estimatedUsd > 0 && (
          <>
            {" "}
            ({fig(p.measuredUsd)} measured through Jupiter, {fig(p.estimatedUsd)} estimated)
          </>
        )}
        {p.measuredUsd > 0 && p.estimatedUsd === 0 && <> (measured through Jupiter)</>}
        {p.measuredUsd === 0 && p.estimatedUsd > 0 && <> (estimated; none measured through Jupiter)</>}
        {p.activeCount > 0 ? (
          <>
            , and {fig(p.activeUsd)} on {p.activeCount} active {p.activeCount === 1 ? "exchange" : "exchanges"}.
          </>
        ) : (
          <>, and no active exchange.</>
        )}
        {marketCapUsd !== null && marketCapUsd > 0 && (
          <>
            {" "}
            That is {pct(p.countedUsd / marketCapUsd, 2)} of the {usdShort(marketCapUsd)} market cap.
          </>
        )}
      </p>
    </>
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
  const label =
    v.type === "solana_pool"
      ? c?.depthSource === "measured"
        ? "measured"
        : "estimated"
      : v.idle
        ? "idle"
        : "active";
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

const daysOf = (r: number) => `${r >= 10 ? Math.round(r).toLocaleString("en-US") : r.toFixed(1)} ${r === 1 ? "day" : "days"}`;

const LABEL_HELP = {
  measured: "We asked Jupiter for a sale quote through this pool and used it.",
  estimated: "No Jupiter quote yet, so depth is worked out from the funds in the pool.",
  active: "The exchange trades at least its listed depth in a day, so we count it.",
  idle: "Its listed orders are more than a day of its own trading, so we leave them out.",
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
    <details open>
      <summary>
        Pool depth checked against Jupiter: {checks.filter((c) => c.status === "ok").length} of {checks.length} pools
      </summary>
      <p className="note">
        Each pool is quoted alone on Jupiter (direct route, that DEX only). Its depth is the sale whose average rate is{" "}
        {(TARGET_SHORTFALL * 100).toFixed(2)}% below a $20 sale&apos;s, which moves a constant-product pool&apos;s price 2%.
        Both figures are shown, with the constant-product estimate from the pool&apos;s reserve; rows where CoinGecko and
        Jupiter are more than 25% apart are marked.
      </p>
      <div className="table-wrap">
        <table className="venues checks stack">
          <thead>
            <tr>
              <th>Pool</th>
              <th className="num">CoinGecko</th>
              <th className="num">Jupiter</th>
              <th className="num">CoinGecko ÷ Jupiter</th>
              <th className="num">{(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of reserve</th>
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
                <td className="num dep" data-label={`${(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of reserve`}>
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
function Share({ id, view, ko }: { id: string; view: DepthView; ko: Set<string> }) {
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
        {copied ? "Link copied" : "Copy link"}
      </button>
      <a className="reset" href={card} target="_blank" rel="noreferrer">
        Share card
      </a>
    </>
  );
}

/** The tab title the Worker gives a token page's first load, kept through in-app navigation. */
function DocTitle({ text }: { text: string }) {
  useEffect(() => {
    document.title = text;
    return () => void (document.title = "Last Venue Standing");
  }, [text]);
  return null;
}
