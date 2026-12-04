import { useEffect, useState, type ReactNode } from "react";
import { COIN_ID, type PoolCheckView, type TokenReport } from "../lib/api.ts";
import { pct, usd, utc } from "../lib/format.ts";
import { headline } from "../lib/method/headline.ts";
import { disagrees, TARGET_SHORTFALL } from "../lib/method/crosscheck.ts";
import { knockOut, presetIds, type Preset } from "../lib/method/knockout.ts";
import { CP_DEPTH_SHARE_OF_RESERVE } from "../lib/method/pools.ts";
import { MAX_DEPTH_TO_VOLUME } from "../lib/method/trust.ts";
import { totalDepth, venuesInView, type DepthView, type Venue } from "../lib/method/venues.ts";
import { Attribution } from "./Attribution.tsx";
import { DepthStrip } from "./DepthStrip.tsx";
import { History } from "./History.tsx";
import { Hazard } from "./Hazard.tsx";
import { HeadlineAnswer, UntrustedFlag } from "./Headline.tsx";
import { Link } from "./router.tsx";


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

  const view: DepthView = search.get("view") === "reported" ? "reported" : "trusted";
  const ko = new Set((search.get("ko") ?? "").split(",").filter(Boolean));

  const map = res.map;
  const h = headline(map, view);
  const reported = totalDepth(map.venues);
  const trustedVenues = venuesInView(map, "trusted");
  const trusted = totalDepth(trustedVenues);
  const venues = venuesInView(map, view);
  const result = knockOut(venues, ko);
  const volumeTotal = venues.reduce((a, v) => a + v.volumeUsd, 0);
  // Share bars are scaled to the deepest venue, so the column compares venues; the % beside it is the share.
  const maxDepth = Math.max(...venues.map((v) => v.sellDepthUsd), 1);
  const untrusted = map.venues.filter((v) => !v.trust.trusted);
  // Latest attempt per pool; res.checks is newest first.
  const checks = new Map<string, PoolCheckView>();
  for (const c of res.checks ?? []) if (!checks.has(c.pool)) checks.set(c.pool, c);

  const href = (next: { view?: DepthView; ko?: string[] }) => {
    const q = new URLSearchParams();
    const v = next.view ?? view;
    if (v !== "trusted") q.set("view", v);
    const k = next.ko ?? [...ko];
    if (k.length) q.set("ko", k.join(","));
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

        <DocTitle text={`${map.name}: what is left without its biggest venue · Last Venue Standing`} />
        <HeadlineAnswer name={map.name} h={h} />

        <div className="controls">
          <span className="toggle" role="group" aria-label="Depth view">
            <Link to={href({ view: "trusted", ko: [] })} aria-current={view === "trusted" ? "true" : undefined}>
              Trusted
            </Link>
            <Link to={href({ view: "reported", ko: [] })} aria-current={view === "reported" ? "true" : undefined}>
              Reported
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
            Depth unavailable: no counted ticker in the {view} view reports a ±2% depth figure. See the excluded tickers
            below.
          </p>
        ) : (
          <>
            <DepthStrip venues={venues} ko={ko} result={result} view={view} />
            <p className="note whatif">Static what-if: in practice some liquidity would move to the surviving venues.</p>

            <div className="table-wrap">
              <table className="venues stack venue-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Type</th>
                    <th className="num">Sell depth</th>
                    <th className="num">Share</th>
                    <th>
                      <span className="sr">Share bar</span>
                    </th>
                    <th className="num">Spread</th>
                    <th className="num">Volume share</th>
                    <th>Flags</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {venues.map((v) => {
                    const share = v.sellDepthUsd / result.totalUsd;
                    const out = ko.has(v.id);
                    return (
                      <tr key={v.id} className={out ? "out" : undefined}>
                        <td className="lead-cell">
                          {out && <Hazard label="Knocked out" />}
                          <span className="x">
                            <VenueName v={v} />
                          </span>
                        </td>
                        <td className="c-type">
                          <span className="type" title={v.type === "exchange" ? "Exchange" : "Solana pool"}>
                            <i className={`sw ${v.type}`} aria-hidden="true" />
                            <span className="type-text">{v.type === "exchange" ? "Exchange" : "Solana pool"}</span>
                          </span>
                        </td>
                        <td className="num dep c-dep">
                          <span className="x">{usd(v.sellDepthUsd)}</span>
                        </td>
                        <td className="num c-share">{pct(share)}</td>
                        <td className="bar" aria-hidden="true">
                          <span className={`share-bar ${v.type}`} style={{ width: `${(v.sellDepthUsd / maxDepth) * 100}%` }} />
                        </td>
                        <td className="num c-spread" data-label="Spread">
                          {v.spreadPct !== null ? `${v.spreadPct.toFixed(2)}%` : "–"}
                        </td>
                        <td className="num c-vol" data-label="Volume share">
                          {volumeTotal > 0 ? pct(v.volumeUsd / volumeTotal) : "–"}
                        </td>
                        <td className="flags">
                          {flags(v, checks.get(v.id)).map((f) => (
                            <span key={f.text} className={`flag ${f.kind === "chip" ? "chip" : f.kind === "hazard" ? "hazard" : "note-flag"}`}>
                              {f.text}
                            </span>
                          ))}
                        </td>
                        <td className="num end">
                          <Link className="act" to={toggle(v.id)} aria-label={`${out ? "Restore" : "Knock out"} ${v.name}`}>
                            {out ? "Restore" : "Knock out"}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2} className="lead-cell">
                      Total ({venues.length} venues)
                    </td>
                    <td className="num dep c-dep">{usd(result.totalUsd)}</td>
                    <td colSpan={6}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
        {view === "trusted" && venues.some((v) => v.type === "solana_pool") && (
          <p className="note method-note">
            Trusted depth counts a Solana pool at its depth measured through Jupiter when a check from the last 48 hours
            converged, scaled to CoinGecko&apos;s current figure. Otherwise it counts{" "}
            {(CP_DEPTH_SHARE_OF_RESERVE * 100).toFixed(2)}% of the pool&apos;s reserve, the ±2% depth of a constant-product
            pool. CoinGecko reports 2% of reserve for every pool type, about 4× that; the estimate understates
            concentrated-liquidity pools. Exchange depth is as CoinGecko reports it, tested only against 24h volume.{" "}
            <Link to={`/method?token=${id}`}>Method</Link>
          </p>
        )}

        <History id={id} name={map.name} view={view} ko={ko} topId={h.top?.id ?? null} />

        {checks.size > 0 && <CrossCheck checks={[...checks.values()]} venues={map.venues} />}

        {untrusted.length > 0 && (
          <details>
            <summary>
              Left out of trusted depth: {untrusted.length} venue(s), <span className="d">{usd(totalDepth(untrusted))}</span>
            </summary>
            <p className="note">
              A venue counts toward trusted depth when its reported sell depth is no more than {MAX_DEPTH_TO_VOLUME}× its
              24h volume. CoinGecko returns no trust score for these tickers, so volume is the only test.
            </p>
            <div className="table-wrap">
              <table className="venues">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th className="num">Sell depth</th>
                    <th className="num">24h volume</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {untrusted.map((v) => (
                    <tr key={v.id}>
                      <td>{v.name}</td>
                      <td className="num dep">{usd(v.sellDepthUsd)}</td>
                      <td className="num">{usd(v.volumeUsd)}</td>
                      <td>
                        {!v.trust.trusted && v.trust.reason === "no_volume"
                          ? "no 24h volume"
                          : `depth is ${v.depthToVolume!.toFixed(1)}× 24h volume`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {map.excluded.length > 0 && (
          <details>
            <summary>Excluded tickers: {map.excluded.length} (stale, anomalous, another chain, or no depth figure)</summary>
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
          <h2>±2% sell depth</h2>
          {reported > 0 ? (
            <dl className="totals">
              <div className={view === "reported" ? "on" : undefined}>
                <dt>Reported</dt>
                <dd className="d">{usd(reported)}</dd>
              </div>
              <div className={view === "trusted" ? "on" : undefined}>
                <dt>Trusted</dt>
                <dd className="d">{usd(trusted)}</dd>
              </div>
              <div>
                <dt>Gap</dt>
                <dd className="d">{usd(reported - trusted)}</dd>
              </div>
            </dl>
          ) : (
            <p>Depth unavailable.</p>
          )}
        </section>
        {reported > 0 && <TrustedSplit venues={trustedVenues} />}
        <dl className="facts">
          <dt>Market cap</dt>
          <dd>{map.marketCapUsd !== null ? usd(map.marketCapUsd) : "not reported"}</dd>
          <dt>Read by CoinGecko</dt>
          <dd>{map.dataAsOf ? utc(map.dataAsOf) : "unknown"}</dd>
          <dt>Fetched</dt>
          <dd>{utc(res.fetchedAt)}</dd>
          <dt>Tickers</dt>
          <dd>
            {map.tickerCount} over {res.pagesRead} page(s)
            {res.hitPageCap && (
              <>
                {" "}
                <span className="flag hazard">page cap reached, totals may be incomplete</span>
              </>
            )}
          </dd>
        </dl>
        <UntrustedFlag h={h} />
        <p>
          <Link to={`/method?token=${id}`}>How each figure is worked out</Link>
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

/** How trusted depth splits between exchanges, measured pools and estimated pools; a part at $0 is named as absent. */
function TrustedSplit({ venues }: { venues: Venue[] }) {
  const part = (keep: (v: Venue) => boolean) => totalDepth(venues.filter(keep));
  const exchanges = part((v) => v.type === "exchange");
  const measured = part((v) => v.depthSource === "measured");
  const estimated = part((v) => v.depthSource === "estimated");
  const fig = (n: number) => <span className="d">{usd(n)}</span>;
  return (
    <p>
      Trusted counts {exchanges > 0 ? <>exchanges at {fig(exchanges)} as reported</> : "no exchange depth"}
      {measured > 0 && estimated > 0 && (
        <>
          , Solana pools at {fig(measured)} measured through Jupiter and {fig(estimated)} estimated from reserve.
        </>
      )}
      {measured > 0 && estimated === 0 && <>, Solana pools at {fig(measured)} measured through Jupiter.</>}
      {measured === 0 && estimated > 0 && <>, Solana pools at {fig(estimated)} estimated from reserve; none measured through Jupiter.</>}
      {measured === 0 && estimated === 0 && <>, and no Solana pool depth.</>}
    </p>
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

type Flag = { text: string; kind: "note" | "chip" | "hazard" };

function flags(v: Venue, check?: PoolCheckView): Flag[] {
  const out: Flag[] = [];
  if (v.depthSource === "measured") out.push({ text: `measured through Jupiter · CoinGecko ${usd(v.reportedDepthUsd!)}`, kind: "note" });
  else if (v.depthSource === "estimated") out.push({ text: `estimated from reserve · CoinGecko ${usd(v.reportedDepthUsd!)}`, kind: "note" });
  else if (check?.jupiterUsd != null && disagrees(v.sellDepthUsd, check.jupiterUsd)) {
    out.push({ text: `Jupiter ${usd(check.jupiterUsd)}`, kind: "hazard" });
  }
  if (v.type === "solana_pool" && !v.pool) out.push({ text: "pool not identified", kind: "note" });
  if (v.pairs.length > 1) out.push({ text: `${v.pairs.length} pairs`, kind: "chip" });
  if (!v.trust.trusted) {
    out.push({ text: v.trust.reason === "no_volume" ? "no 24h volume" : `depth ${v.depthToVolume!.toFixed(1)}× volume`, kind: "hazard" });
  }
  return out;
}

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
  if (view === "reported") q.set("view", view);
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
